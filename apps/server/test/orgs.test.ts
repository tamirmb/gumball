import type { GroupSummary, InvitePreview, Me, OrgDetails, OrgMember } from "@tokencount/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { devices, deviceShares, groupMembers, groups, invites, orgMembers, orgs, user } from "../src/db/schema.js";
import { features } from "../src/features.js";
import { database, decide, linkDevice, poll, send, signIn, startLogin } from "./helpers.js";

const cookies: Record<string, string> = {};

function as(person: string, method: string, path: string, body?: unknown) {
  return send(method, `/api/v1${path}`, body, { Cookie: cookies[person]! });
}

async function read<T>(person: string, path: string): Promise<T> {
  const response = await as(person, "GET", path);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

async function create(person: string, path: string, body: unknown) {
  const response = await as(person, "POST", path, body);
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string; token: string };
}

const idOf = (person: string) =>
  database.select().from(user).where(eq(user.email, `${person}@example.com`)).get()!.id;

async function invite(inviter: string, groupId: string, ...people: string[]) {
  const { token } = await create(inviter, `/orgs/${orgId}/invites`, { groupId });
  for (const person of people) {
    expect((await as(person, "POST", "/invites/accept", { token })).status).toBe(200);
  }
}

let orgId: string;
let root: string;
let engineering: string;
let vision: string;
let sales: string;

/**
 * Acme has Engineering (containing Vision) and Sales.
 * sam: owner, ada: org admin, eli: Engineering admin, vic: Vision member, sue: Sales member.
 * olga owns a separate org.
 */
beforeEach(async () => {
  for (const person of ["sam", "ada", "eli", "vic", "sue", "olga"]) cookies[person] = await signIn(person);
  orgId = (await create("sam", "/orgs", { name: "Acme" })).id;
  root = (await read<OrgDetails>("sam", `/orgs/${orgId}`)).groups[0]!.id;
  const addGroup = async (name: string, parentId: string) =>
    (await create("sam", `/orgs/${orgId}/groups`, { name, parentId })).id;
  engineering = await addGroup("Engineering", root);
  vision = await addGroup("Vision", engineering);
  sales = await addGroup("Sales", root);
  await invite("sam", root, "ada");
  await invite("sam", engineering, "eli");
  await invite("sam", vision, "vic");
  await invite("sam", sales, "sue");
  await as("sam", "PATCH", `/orgs/${orgId}/members/${idOf("ada")}`, { role: "admin" });
  await as("sam", "PUT", `/orgs/${orgId}/groups/${engineering}/members/${idOf("eli")}`, { role: "admin" });
});

describe("permissions", () => {
  // Expected status for: owner, org admin, Engineering admin, ordinary member, outsider.
  const everyone = ["sam", "ada", "eli", "vic", "olga"] as const;
  const cases: [string, number[], () => [string, string, unknown?]][] = [
    ["view the org", [200, 200, 200, 200, 404], () => ["GET", ""]],
    ["list org members", [200, 200, 200, 403, 404], () => ["GET", "/members"]],
    ["list group members", [200, 200, 403, 403, 404], () => ["GET", `/groups/${sales}/members`]],
    ["list Vision members", [200, 200, 200, 403, 404], () => ["GET", `/groups/${vision}/members`]],
    ["rename the org", [204, 403, 403, 403, 404], () => ["PATCH", "", { name: "New" }]],
    ["change the address", [204, 403, 403, 403, 404], () => ["PATCH", "", { address: "new-acme" }]],
    ["delete the org", [204, 403, 403, 403, 404], () => ["DELETE", "", { name: "Acme" }]],
    ["change an org role", [204, 403, 403, 403, 404], () => ["PATCH", `/members/${idOf("sue")}`, { role: "admin" }]],
    ["remove a member from the org", [204, 204, 403, 403, 404], () => ["DELETE", `/members/${idOf("sue")}`]],
    ["remove an org admin", [204, 204, 403, 403, 404], () => ["DELETE", `/members/${idOf("ada")}`]],
    ["add a department", [201, 201, 403, 403, 404], () => ["POST", "/groups", { name: "Legal", parentId: root }]],
    ["add a team in Engineering", [201, 201, 201, 403, 404], () => ["POST", "/groups", { name: "Web", parentId: engineering }]],
    ["add a team in Sales", [201, 201, 403, 403, 404], () => ["POST", "/groups", { name: "Web", parentId: sales }]],
    ["rename Engineering", [204, 204, 204, 403, 404], () => ["PATCH", `/groups/${engineering}`, { name: "R&D" }]],
    ["rename Vision", [204, 204, 204, 403, 404], () => ["PATCH", `/groups/${vision}`, { name: "Sight" }]],
    ["rename Sales", [204, 204, 403, 403, 404], () => ["PATCH", `/groups/${sales}`, { name: "Deals" }]],
    ["move Vision", [204, 204, 403, 403, 404], () => ["PATCH", `/groups/${vision}`, { parentId: sales }]],
    ["delete Vision", [204, 204, 204, 403, 404], () => ["DELETE", `/groups/${vision}`]],
    ["delete Sales", [204, 204, 403, 403, 404], () => ["DELETE", `/groups/${sales}`]],
    ["add someone to Vision", [204, 204, 204, 403, 404], () => ["PUT", `/groups/${vision}/members/${idOf("sue")}`, { role: "member" }]],
    ["add someone to Sales", [204, 204, 403, 403, 404], () => ["PUT", `/groups/${sales}/members/${idOf("vic")}`, { role: "admin" }]],
    ["remove someone from Vision", [204, 204, 204, 403, 404], () => ["DELETE", `/groups/${vision}/members/${idOf("vic")}`]],
    ["remove someone from Sales", [204, 204, 403, 403, 404], () => ["DELETE", `/groups/${sales}/members/${idOf("sue")}`]],
    ["invite to the org", [201, 201, 403, 403, 404], () => ["POST", "/invites", { groupId: root }]],
    ["invite to Vision", [201, 201, 201, 403, 404], () => ["POST", "/invites", { groupId: vision }]],
    ["invite to Sales", [201, 201, 403, 403, 404], () => ["POST", "/invites", { groupId: sales }]],
    ["see the usage of a group they are not in", [200, 200, 200, 200, 404], () => ["GET", `/groups/${sales}/usage?period=all`]],
    ["hide individuals", [204, 403, 403, 403, 404], () => ["PATCH", "", { showsIndividuals: false }]],
    ["hide names in the org", [204, 403, 403, 403, 404], () => ["PATCH", "", { anonymizesPeople: true }]],
    ["hide names in Vision", [204, 204, 204, 403, 404], () => ["PATCH", `/groups/${vision}`, { anonymizesPeople: true }]],
    ["choose their own nickname", [204, 204, 204, 204, 404], () => ["PUT", "/nickname", { nickname: "Ghost" }]],
    ["join a closed group", [403, 403, 403, 403, 404], () => ["POST", `/groups/${sales}/join`]],
  ];
  const checks = cases.flatMap(([action, statuses, build]) =>
    everyone.map((person, index) => ({ action, person, status: statuses[index]!, build })),
  );
  test.each(checks)("$person: $action -> $status", async ({ person, status, build }) => {
    const [method, path, body] = build();
    expect((await as(person, method, `/orgs/${orgId}${path}`, body)).status).toBe(status);
  });

  test("groups, members and invites of another org are out of reach", async () => {
    const other = (await create("olga", "/orgs", { name: "Other" })).id;
    const otherRoot = (await read<OrgDetails>("olga", `/orgs/${other}`)).groups[0]!.id;
    const inviteId = (await create("sam", `/orgs/${orgId}/invites`, { groupId: sales })) && database.select().from(invites).all().at(-1)!.id;
    const attempts: [string, string, unknown?][] = [
      ["PATCH", `/groups/${sales}`, { name: "Stolen" }],
      ["DELETE", `/groups/${sales}`],
      ["POST", "/groups", { name: "Mole", parentId: sales }],
      ["PUT", `/groups/${sales}/members/${idOf("olga")}`, { role: "admin" }],
      ["PUT", `/groups/${otherRoot}/members/${idOf("sue")}`, { role: "admin" }],
      ["GET", `/groups/${sales}/members`],
      ["GET", `/groups/${sales}/usage?period=all`],
      ["POST", "/invites", { groupId: sales }],
      ["DELETE", `/invites/${inviteId}`],
      ["DELETE", `/members/${idOf("sue")}`],
    ];
    for (const [method, path, body] of attempts) {
      const { status } = await as("olga", method, `/orgs/${other}${path}`, body);
      expect([path, status]).toEqual([path, path.includes(otherRoot) ? 400 : 404]);
    }
  });

  test("managers see emails and who is sharing", async () => {
    const [person] = await read<OrgMember[]>("eli", `/orgs/${orgId}/members`);
    expect(person).toHaveProperty("email");
    expect(person).toHaveProperty("isSharing");
  });

  test("only listed people can create orgs", async () => {
    expect((await as("vic", "POST", "/orgs", { name: "Mine" })).status).toBe(403);
    expect(await read<Me>("vic", "/me")).toMatchObject({ canCreateOrg: false, orgs: [{ name: "Acme", role: "member" }] });
  });

  test("changes from another website are refused", async () => {
    const headers = { Cookie: cookies.sam!, Origin: "https://evil.example" };
    expect((await send("PATCH", `/api/v1/orgs/${orgId}`, { name: "Hacked" }, headers)).status).toBe(403);
  });
});

describe("owners", () => {
  test("the last owner cannot leave or step down until someone else is an owner", async () => {
    const own = `/orgs/${orgId}/members/${idOf("sam")}`;
    expect((await as("sam", "DELETE", own)).status).toBe(409);
    expect((await as("sam", "PATCH", own, { role: "member" })).status).toBe(409);
    await as("sam", "PATCH", `/orgs/${orgId}/members/${idOf("ada")}`, { role: "owner" });
    expect((await as("sam", "PATCH", own, { role: "member" })).status).toBe(204);
  });

  test("an org admin cannot remove an owner or another admin", async () => {
    await as("sam", "PATCH", `/orgs/${orgId}/members/${idOf("sue")}`, { role: "admin" });
    for (const person of ["sam", "sue"]) {
      expect((await as("ada", "DELETE", `/orgs/${orgId}/members/${idOf(person)}`)).status).toBe(403);
    }
  });
});

describe("groups", () => {
  const find = async (id: string) =>
    (await read<OrgDetails>("vic", `/orgs/${orgId}`)).groups.find((group) => group.id === id) as GroupSummary;

  test("the top-level group carries the name it was created with, also after renaming", async () => {
    expect((await find(root)).name).toBe("Acme");
    await as("sam", "PATCH", `/orgs/${orgId}`, { name: "Acme Labs" });
    expect((await find(root)).name).toBe("Acme Labs");
  });

  test("counts include subgroups and count each person once", async () => {
    expect((await find(engineering)).memberCount).toBe(2);
    await as("sam", "PUT", `/orgs/${orgId}/groups/${engineering}/members/${idOf("vic")}`, { role: "member" });
    expect((await find(engineering)).memberCount).toBe(2);
    expect((await find(root)).memberCount).toBe(5);
  });

  test("a group cannot be moved inside itself", async () => {
    for (const parentId of [engineering, vision]) {
      const response = await as("sam", "PATCH", `/orgs/${orgId}/groups/${engineering}`, { parentId });
      expect([response.status, await response.json()]).toEqual([400, { error: "group_inside_itself" }]);
    }
  });

  test("names must be unique next to each other, and groups with subgroups stay", async () => {
    expect((await as("sam", "POST", `/orgs/${orgId}/groups`, { name: "sales", parentId: root })).status).toBe(409);
    expect((await as("sam", "POST", `/orgs/${orgId}/groups`, { name: "sales", parentId: engineering })).status).toBe(201);
    expect((await as("sam", "DELETE", `/orgs/${orgId}/groups/${engineering}`)).status).toBe(409);
    expect((await as("sam", "DELETE", `/orgs/${orgId}/groups/${root}`)).status).toBe(400);
  });

  test("open groups can be joined and left", async () => {
    await as("sam", "PATCH", `/orgs/${orgId}/groups/${sales}`, { allowSelfJoin: true });
    expect((await as("vic", "POST", `/orgs/${orgId}/groups/${sales}/join`)).status).toBe(204);
    expect((await find(sales)).myRole).toBe("member");
    expect((await as("vic", "DELETE", `/orgs/${orgId}/groups/${sales}/members/${idOf("vic")}`)).status).toBe(204);
    expect((await find(sales)).myRole).toBeNull();
  });

  test("joining an open group again does not change an admin into a member", async () => {
    await as("sam", "PATCH", `/orgs/${orgId}/groups/${engineering}`, { allowSelfJoin: true });
    await as("eli", "POST", `/orgs/${orgId}/groups/${engineering}/join`);
    expect((await as("eli", "PATCH", `/orgs/${orgId}/groups/${engineering}`, { name: "R&D" })).status).toBe(204);
  });
});

describe("custom addresses", () => {
  afterEach(() => vi.restoreAllMocks());

  test("an address works in place of the ID, in any case, and outlives a rename", async () => {
    const { id } = await create("sam", "/orgs", { name: "Night Owls", address: " Night-Owls " });
    expect((await as("sam", "PATCH", "/orgs/night-owls", { name: "Early Birds" })).status).toBe(204);
    for (const key of [id, "night-owls", "NIGHT-OWLS"]) {
      expect(await read("sam", `/orgs/${key}`)).toMatchObject({ id, name: "Early Birds", address: "night-owls" });
    }
    const { groups: [top] } = await read<OrgDetails>("sam", "/orgs/night-owls");
    await create("sam", "/orgs/night-owls/invites", { groupId: top!.id });
    expect((await as("sam", "GET", `/orgs/night-owls/groups/${top!.id}/usage?period=all`)).status).toBe(200);
    expect((await as("vic", "GET", "/orgs/night-owls")).status).toBe(404);
  });

  test("an owner can change and remove an address, which frees the old one", async () => {
    const { id } = await create("sam", "/orgs", { name: "Owls", address: "owls" });
    await create("olga", "/orgs", { name: "Larks", address: "larks" });
    const change = async (address: string | null) => (await as("sam", "PATCH", `/orgs/${id}`, { address })).status;

    expect(await change("larks")).toBe(409);
    expect(await change("no--good")).toBe(400);
    expect(await change("owls")).toBe(204);
    expect(await change("Night-Owls")).toBe(204);
    expect(await read("sam", "/orgs/night-owls")).toMatchObject({ id, address: "night-owls" });
    expect((await as("sam", "GET", "/orgs/owls")).status).toBe(404);
    await create("olga", "/orgs", { name: "Other owls", address: "owls" });

    expect(await change(null)).toBe(204);
    expect((await as("sam", "GET", "/orgs/night-owls")).status).toBe(404);
    expect(await read("sam", `/orgs/${id}`)).toMatchObject({ address: null });
    expect(await change("owls")).toBe(409);
  });

  test("a group ID is 24 letters and digits, which is too long to be taken as an address", async () => {
    for (const id of [orgId, root, engineering]) {
      expect(id).toMatch(/^[a-z0-9]{24}$/);
      expect((await as("olga", "POST", "/orgs", { name: "Copy", address: id })).status).toBe(400);
    }
  });

  test("an address is optional and belongs to one group", async () => {
    expect(await read("sam", `/orgs/${orgId}`)).toMatchObject({ address: null });
    await create("sam", "/orgs", { name: "First", address: "owls" });
    const second = await as("olga", "POST", "/orgs", { name: "Second", address: "OWLS" });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: "address_taken" });
    expect((await read<Me>("olga", "/me")).orgs).toEqual([]);
  });

  test.each(["", "ab", "a".repeat(21), "-owls", "owls-", "night--owls", "night owls", "night/owls", "öwls"])(
    "%j is not a valid address",
    async (address) => {
      expect((await as("sam", "POST", "/orgs", { name: "Owls", address })).status).toBe(400);
    },
  );

  test("people without the feature can create plain groups, and existing addresses keep working", async () => {
    await create("sam", "/orgs", { name: "Owls", address: "owls" });
    expect((await read<Me>("sam", "/me")).features).toEqual({ customAddress: true });

    vi.spyOn(features, "customAddress").mockReturnValue(false);
    expect((await read<Me>("sam", "/me")).features).toEqual({ customAddress: false });
    const refused = await as("sam", "POST", "/orgs", { name: "Larks", address: "larks" });
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: "upgrade_required" });
    await create("sam", "/orgs", { name: "Larks" });
    expect((await as("sam", "GET", "/orgs/owls")).status).toBe(200);
    expect((await as("sam", "PATCH", "/orgs/owls", { address: "new-owls" })).status).toBe(402);
    expect((await as("sam", "PATCH", "/orgs/owls", { name: "Still owls" })).status).toBe(204);
    expect((await as("sam", "PATCH", "/orgs/owls", { address: null })).status).toBe(204);
  });
});

describe("joining", () => {
  test("an invite works for the allowed number of people and shows where it leads", async () => {
    const { token } = await create("sam", `/orgs/${orgId}/invites`, { groupId: sales, maxUses: 1 });
    const preview = await as("olga", "POST", "/invites/preview", { token });
    expect(await preview.json()).toEqual({ orgName: "Acme", groupName: "Sales" } satisfies InvitePreview);
    // Someone already in the group does not use up the place.
    expect((await as("sue", "POST", "/invites/accept", { token })).status).toBe(200);
    expect((await as("olga", "POST", "/invites/accept", { token })).status).toBe(200);
    cookies.zoe = await signIn("zoe");
    expect((await as("zoe", "POST", "/invites/accept", { token })).status).toBe(404);
  });

  test("expired, revoked and invented invites do not work", async () => {
    const accept = async (token: string) => (await as("olga", "POST", "/invites/accept", { token })).status;
    const revoked = await create("sam", `/orgs/${orgId}/invites`, { groupId: root });
    for (const { id } of await read<{ id: string }[]>("sam", `/orgs/${orgId}/invites`)) {
      expect((await as("sam", "DELETE", `/orgs/${orgId}/invites/${id}`)).status).toBe(204);
    }
    const expired = await create("sam", `/orgs/${orgId}/invites`, { groupId: root, expiresInDays: 1 });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 86_400_000 });
    expect([await accept(revoked.token), await accept(expired.token), await accept("nope")]).toEqual([404, 404, 404]);
  });

  test("people from the company's Workspace domain can join once an owner allows it", async () => {
    expect((await as("olga", "POST", `/orgs/${orgId}/join`)).status).toBe(404);
    await as("sam", "PATCH", `/orgs/${orgId}`, { allowDomainJoin: true });
    expect((await read<Me>("olga", "/me")).joinableOrgs).toEqual([{ id: orgId, name: "Acme" }]);
    database.update(user).set({ hostedDomain: "other.com" }).where(eq(user.id, idOf("olga"))).run();
    expect((await as("olga", "POST", `/orgs/${orgId}/join`)).status).toBe(404);
    database.update(user).set({ hostedDomain: "example.com" }).where(eq(user.id, idOf("olga"))).run();
    expect((await as("olga", "POST", `/orgs/${orgId}/join`)).status).toBe(204);
  });

  test("signing in again refreshes the recorded Workspace domain", async () => {
    const domain = () => database.select().from(user).where(eq(user.id, idOf("olga"))).get()!.hostedDomain;
    expect(domain()).toBe("example.com");
    database.update(user).set({ hostedDomain: "stale.example" }).where(eq(user.id, idOf("olga"))).run();
    await signIn("olga");
    expect(domain()).toBe("example.com");
  });

  test("nobody can claim a Workspace domain through their profile", async () => {
    database.update(user).set({ hostedDomain: null }).where(eq(user.id, idOf("olga"))).run();
    await send("POST", "/api/auth/update-user", { hostedDomain: "example.com" }, { Cookie: cookies.olga! });
    expect(database.select().from(user).where(eq(user.id, idOf("olga"))).get()!.hostedDomain).toBeNull();
  });
});

describe("sharing devices", () => {
  const shares = () => database.select().from(deviceShares).all();
  const daysAgo = (date: Date) => Math.round((Date.now() - date.getTime()) / 86_400_000);

  test("the choice made while approving applies to the new device", async () => {
    const { deviceId } = await linkDevice(cookies.vic!, [{ orgId, includeHistory: true }]);
    expect(shares()).toMatchObject([{ deviceId, orgId, userId: idOf("vic") }]);
    expect(daysAgo(shares()[0]!.sharedSince)).toBe(30);
    await linkDevice(cookies.vic!, []);
    expect(shares()).toHaveLength(1);
  });

  test("sharing can be started and stopped later, only by the device's owner", async () => {
    const { deviceId } = await linkDevice(cookies.vic!);
    const path = `/devices/${deviceId}/shares/${orgId}`;
    expect((await as("sam", "PUT", path, { includeHistory: true })).status).toBe(404);
    expect((await as("vic", "PUT", path, { includeHistory: false })).status).toBe(204);
    expect(daysAgo(shares()[0]!.sharedSince)).toBe(0);
    expect((await as("sam", "DELETE", path)).status).toBe(404);
    expect((await as("vic", "DELETE", path)).status).toBe(204);
    expect(shares()).toHaveLength(0);
  });

  test("a device cannot be shared with an org its owner is not in", async () => {
    const login = await startLogin();
    expect((await decide(login.user_code, cookies.olga!, "approve", [{ orgId, includeHistory: true }])).status).toBe(404);
    expect(await (await poll(login.device_code)).json()).toEqual({ error: "authorization_pending" });
  });

  test("leaving between approving and linking shares nothing", async () => {
    const login = await startLogin();
    await decide(login.user_code, cookies.vic!, "approve", [{ orgId, includeHistory: true }]);
    await as("vic", "DELETE", `/orgs/${orgId}/members/${idOf("vic")}`);
    expect((await poll(login.device_code)).status).toBe(200);
    expect(shares()).toHaveLength(0);
  });

  test("an unlinked device stays listed until its usage is no longer shared", async () => {
    const { deviceId } = await linkDevice(cookies.vic!, [{ orgId, includeHistory: true }]);
    await as("vic", "DELETE", `/devices/${deviceId}`);
    expect(await read("vic", "/me/devices")).toMatchObject([{ id: deviceId, isLinked: false }]);
    await as("vic", "DELETE", `/devices/${deviceId}/shares/${orgId}`);
    expect(await read("vic", "/me/devices")).toEqual([]);
  });

  test("leaving the org removes the person's groups and sharing, but not their device", async () => {
    await linkDevice(cookies.vic!, [{ orgId, includeHistory: true }]);
    expect((await as("vic", "DELETE", `/orgs/${orgId}/members/${idOf("vic")}`)).status).toBe(204);
    expect(shares()).toHaveLength(0);
    expect(database.select().from(groupMembers).where(eq(groupMembers.userId, idOf("vic"))).all()).toEqual([]);
    expect(database.select().from(orgMembers).where(eq(orgMembers.userId, idOf("vic"))).all()).toEqual([]);
    expect(await read<unknown[]>("vic", "/me/devices")).toHaveLength(1);
  });
});

test("deleting a top-level group needs its name, and leaves people, devices and other groups alone", async () => {
  await linkDevice(cookies.vic!, [{ orgId, includeHistory: true }]);
  const other = (await create("olga", "/orgs", { name: "Friends" })).id;
  expect((await as("sam", "DELETE", `/orgs/${orgId}`, { name: "acme" })).status).toBe(400);
  expect(database.select().from(orgs).all()).toHaveLength(2);

  expect((await as("sam", "DELETE", `/orgs/${orgId}`, { name: "Acme" })).status).toBe(204);
  expect(database.select().from(orgs).all()).toMatchObject([{ id: other }]);
  expect(database.select().from(groups).all()).toMatchObject([{ orgId: other }]);
  expect(database.select().from(orgMembers).all()).toMatchObject([{ orgId: other }]);
  for (const table of [groupMembers, invites, deviceShares]) expect(database.select().from(table).all()).toEqual([]);
  expect(database.select().from(devices).all()).toHaveLength(1);
  expect(database.select().from(user).all()).toHaveLength(6);
  expect((await as("vic", "GET", `/orgs/${orgId}`)).status).toBe(404);
});
