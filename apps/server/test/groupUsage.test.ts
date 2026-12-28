import type { GroupUsage, OrgDetails, Period, UsageBucket } from "@tokencount/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { deviceShares, user } from "../src/db/schema.js";
import { database, linkDevice, send, signIn } from "./helpers.js";

// A Wednesday.
const NOW = Date.parse("2026-12-30T15:30:00Z");
const million = 1_000_000;
const cookies: Record<string, string> = {};
const tokens: Record<string, string> = {};
let orgId: string;
let root: string;
let engineering: string;
let vision: string;
let sales: string;

async function call<T = void>(person: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, `/api/v1${path}`, body, { Cookie: cookies[person]! });
  expect(response.status).toBeLessThan(300);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const idOf = (person: string) =>
  database.select().from(user).where(eq(user.email, `${person}@example.com`)).get()!.id;

const view = (person: string, groupId: string, period: Period = "month") =>
  call<GroupUsage>(person, "GET", `/orgs/${orgId}/groups/${groupId}/usage?period=${period}`);

async function use(person: string, changes: Partial<UsageBucket> = {}, token = tokens[person]!) {
  const bucket = {
    hour: "2026-12-30T10:00:00Z", sessionId: `${person}-session`, model: "claude-opus-5-6", entrypoint: "cli",
    speed: "standard", inputTokens: million, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0,
    cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, responseCount: 1, webSearchCount: 0, webFetchCount: 0, ...changes,
  };
  const response = await send(
    "POST", "/api/v1/usage",
    { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1, buckets: [bucket] },
    { Authorization: `Bearer ${token}` },
  );
  expect(await response.json()).toMatchObject({ rejected: [] });
}

const place = (person: string, groupId: string, role = "member") =>
  call("sam", "PUT", `/orgs/${orgId}/groups/${groupId}/members/${idOf(person)}`, { role });

/** sam owns Acme. eli manages Engineering, vic is in Vision below it, sue is in Sales. */
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const people = ["sam", "eli", "vic", "sue"];
  for (const person of people) cookies[person] = await signIn(person);
  orgId = (await call<{ id: string }>("sam", "POST", "/orgs", { name: "Acme" })).id;
  root = (await call<OrgDetails>("sam", "GET", `/orgs/${orgId}`)).groups[0]!.id;
  const addGroup = async (name: string, parentId: string) =>
    (await call<{ id: string }>("sam", "POST", `/orgs/${orgId}/groups`, { name, parentId })).id;
  engineering = await addGroup("Engineering", root);
  vision = await addGroup("Vision", engineering);
  sales = await addGroup("Sales", root);
  const { token } = await call<{ token: string }>("sam", "POST", `/orgs/${orgId}/invites`, { groupId: root });
  for (const person of people.slice(1)) await call(person, "POST", "/invites/accept", { token });
  await place("eli", engineering, "admin");
  await place("vic", vision);
  await place("sue", sales);
  for (const person of people) {
    tokens[person] = (await linkDevice(cookies[person]!, [{ orgId, includeHistory: true }])).deviceToken;
  }
});

describe("adding up", () => {
  test("people, subgroups, models, apps and the trend all describe the same usage", async () => {
    await use("vic", { outputTokens: million, cacheReadTokens: 5 * million });
    await use("vic", { hour: "2026-12-28T10:00:00Z", sessionId: "other", entrypoint: "claude-vscode" });
    await use("sue", { model: "claude-sonnet-5-6" });
    const seen = await view("sue", root);
    expect(seen).toMatchObject({ memberCount: 4, sharingPeople: 4, activePeople: 2, sessions: 3 });
    expect(seen.usage).toMatchObject({ tokens: 9 * million, responses: 3, unpricedTokens: 0 });
    expect(seen.usage!.cost).toBeCloseTo(4 + 20 + 1 + 4 + 2);
    const vic = seen.people.find(({ name }) => name === "vic")!;
    expect(vic).toMatchObject({ activeDays: 2, sessions: 2, isMe: false });
    expect(vic.usage.cost).toBeCloseTo(29);
    expect(seen.people.find(({ name }) => name === "sue")!.isMe).toBe(true);
    for (const parts of [seen.people, seen.subgroups, seen.models, seen.apps, seen.trend.points]) {
      const usages = parts.map(({ usage }) => usage!);
      expect(usages.reduce((sum, usage) => sum + usage.tokens, 0)).toBe(9 * million);
      expect(usages.reduce((sum, usage) => sum + usage.cost, 0)).toBeCloseTo(31);
    }
  });

  test("a group includes its subgroups and nobody else", async () => {
    for (const person of ["eli", "vic", "sue"]) await use(person);
    const names = async (groupId: string) => (await view("sam", groupId)).people.map(({ name }) => name).sort();
    expect(await names(root)).toEqual(["eli", "sue", "vic"]);
    expect(await names(engineering)).toEqual(["eli", "vic"]);
    expect(await names(vision)).toEqual(["vic"]);
    expect((await view("sam", engineering)).subgroups).toMatchObject([
      { name: "Vision", activePeople: 1, usage: { tokens: million } },
      { id: null, name: null, memberCount: 1, usage: { tokens: million } },
    ]);
  });

  test("someone in two subgroups counts toward both, but once in the total", async () => {
    await place("vic", engineering);
    await place("vic", sales);
    await use("vic");
    const seen = await view("sam", root);
    expect(seen.usage!.tokens).toBe(million);
    const tokensOf = (name: string) => seen.subgroups.find((group) => group.name === name)!.usage!.tokens;
    expect([tokensOf("Engineering"), tokensOf("Sales")]).toEqual([million, million]);
  });

  test("moving someone moves their past usage", async () => {
    await use("vic");
    await call("sam", "DELETE", `/orgs/${orgId}/groups/${vision}/members/${idOf("vic")}`);
    await place("vic", sales);
    expect((await view("sam", engineering)).usage!.tokens).toBe(0);
    expect((await view("sam", sales)).usage!.tokens).toBe(million);
  });

  test("usage without a price is reported separately and still counts as tokens", async () => {
    await use("vic", { model: "claude-next-9" });
    expect((await view("sam", root)).usage).toMatchObject({ cost: 0, tokens: million, unpricedTokens: million });
  });

  test("periods use the group's timezone", async () => {
    // 03:00 UTC on 1 December is still 30 November in New York.
    await use("vic", { hour: "2026-12-01T03:00:00Z" });
    expect((await view("sam", root)).usage!.tokens).toBe(million);
    await call("sam", "PATCH", `/orgs/${orgId}`, { timezone: "America/New_York" });
    expect((await view("sam", root)).usage!.tokens).toBe(0);
    expect((await view("sam", root, "all")).trend.points[0]).toMatchObject({ step: "2026-11-30", activePeople: 1 });
    const response = await send("PATCH", `/api/v1/orgs/${orgId}`, { timezone: "Mars/Base" }, { Cookie: cookies.sam! });
    expect(response.status).toBe(400);
  });
});

describe("ranges and filters", () => {
  const ask = (person: string, query: string) =>
    send("GET", `/api/v1/orgs/${orgId}/groups/${root}/${query}`, undefined, { Cookie: cookies[person]! });

  test("a custom range includes its first and last day and nothing else", async () => {
    for (const day of ["09", "10", "11", "12"]) await use("vic", { hour: `2026-12-${day}T23:00:00Z` });
    const seen = (await (await ask("sue", "usage?from=2026-12-10&to=2026-12-11")).json()) as GroupUsage;
    expect(seen.usage!.tokens).toBe(2 * million);
    expect(seen.trend.points.map(({ step }) => step)).toEqual(["2026-12-10", "2026-12-11"]);
    const single = (await (await ask("sue", "usage?from=2026-12-10&to=2026-12-10")).json()) as GroupUsage;
    expect(single.trend).toMatchObject({ unit: "hour" });
    expect(single.trend.points).toHaveLength(24);
  });

  test("refuses unclear or endless ranges", async () => {
    for (const query of [
      "", "period=year", "from=2026-12-10", "from=2026-12-11&to=2026-12-10", "from=0001-01-01&to=2026-12-10",
      "from=2026-02-30&to=2026-12-10", "period=all&from=2026-12-10&to=2026-12-11",
    ]) {
      expect((await ask("sam", `usage?${query}`)).status, query).toBe(400);
    }
  });

  test("filters by model and app, and still offers the other choices", async () => {
    await use("vic");
    await use("vic", { model: "claude-sonnet-5-6", entrypoint: "claude-vscode" });
    await use("sue", { entrypoint: "claude-vscode" });
    const filtered = async (query: string) => (await (await ask("sam", `usage?period=month&${query}`)).json()) as GroupUsage;
    const opus = await filtered("model=claude-opus-5-6");
    expect(opus).toMatchObject({ activePeople: 2, usage: { tokens: 2 * million }, apps: [{}, {}] });
    expect(opus.filters).toEqual({ models: ["claude-opus-5-6", "claude-sonnet-5-6"], apps: ["claude-vscode", "cli"] });
    expect(await filtered("model=claude-opus-5-6&app=cli")).toMatchObject({ activePeople: 1, usage: { tokens: million } });
  });

  test("a filter cannot single out people when individuals are hidden", async () => {
    await call("sam", "PATCH", `/orgs/${orgId}`, { showsIndividuals: false });
    await use("vic", { model: "claude-sonnet-5-6" });
    await use("eli");
    const few = (await (await ask("sue", "usage?period=month")).json()) as GroupUsage;
    expect(few.filters).toEqual({ models: [], apps: [] });
    await use("sam");
    const narrowed = (await (await ask("sue", "usage?period=month&model=claude-sonnet-5-6")).json()) as GroupUsage;
    expect(narrowed).toMatchObject({ activePeople: 1, usage: null, sessions: null, models: [], trend: { points: [] } });
  });

  test("managers export the same usage as they see, in the group's days", async () => {
    await call("sam", "PATCH", `/orgs/${orgId}`, { timezone: "America/New_York" });
    database.update(user).set({ name: '=1+1, "vic"' }).where(eq(user.id, idOf("vic"))).run();
    await use("vic", { hour: "2026-12-29T03:00:00Z" });
    await use("vic", { hour: "2026-12-29T04:00:00Z" });
    await use("sue", { model: "claude-next-9" });
    const response = await ask("sam", "usage.csv?period=month");
    expect(response.headers.get("Content-Disposition")).toContain("usage.csv");
    // Read as bytes, because text() drops the byte order mark.
    const csv = Buffer.from(await response.arrayBuffer()).toString("utf8");
    expect(csv.split("\r\n").slice(1)).toEqual([
      `2026-12-28,"'=1+1, ""vic""",vic@example.com,claude-opus-5-6,standard,cli,2,2000000,0,0,0,2000000,8`,
      "2026-12-30,sue,sue@example.com,claude-next-9,standard,cli,1,1000000,0,0,0,1000000,",
      "",
    ]);
    expect(csv.startsWith("\uFEFFDay,Name,Email")).toBe(true);
    expect((await ask("sue", "usage.csv?period=month")).status).toBe(403);
    expect((await ask("eli", "usage.csv?period=month")).status).toBe(403);
  });

  test("points managers to impossible hours without changing the totals", async () => {
    await use("vic", { inputTokens: 5 * million });
    await use("sue", { responseCount: 30_000, hour: "2026-12-30T09:00:00Z" });
    await use("eli");
    const seen = await view("sam", root);
    expect(seen.unusualHours).toMatchObject([
      { name: "vic", hour: "2026-12-30T10:00:00.000Z", reason: "too_much_per_response", tokens: 5 * million },
      { name: "sue", reason: "too_much_per_hour", responses: 30_000 },
    ]);
    expect(seen.usage!.tokens).toBe(7 * million);
    expect((await view("sue", root)).unusualHours).toEqual([]);
  });
});

describe("sharing", () => {
  test("usage from before sharing began, and the hour it began in, stay private", async () => {
    database.update(deviceShares).set({ sharedSince: new Date("2026-12-30T10:20:00Z") })
      .where(eq(deviceShares.userId, idOf("vic"))).run();
    for (const hour of [9, 10]) await use("vic", { hour: `2026-12-30T${String(hour).padStart(2, "0")}:00:00Z` });
    expect(await view("sam", root, "all")).toMatchObject({ usage: { tokens: 0 }, activePeople: 0, people: [] });
    await use("vic", { hour: "2026-12-30T11:00:00Z" });
    expect((await view("sam", root, "all")).usage!.tokens).toBe(million);
  });

  test("devices that are not shared, or no longer shared, do not count", async () => {
    const second = await linkDevice(cookies.vic!);
    await use("vic", { sessionId: "private" }, second.deviceToken);
    expect((await view("sam", root)).usage!.tokens).toBe(0);
    await use("vic");
    expect((await view("sam", root)).usage!.tokens).toBe(million);
    for (const { deviceId, userId } of database.select().from(deviceShares).all()) {
      if (userId === idOf("vic")) await call("vic", "DELETE", `/devices/${deviceId}/shares/${orgId}`);
    }
    expect(await view("sam", root)).toMatchObject({ usage: { tokens: 0 }, sharingPeople: 3 });
  });

  test("sharing with one top-level group shows nothing to another", async () => {
    await use("vic");
    const other = (await call<{ id: string }>("sam", "POST", "/orgs", { name: "Friends" })).id;
    const details = await call<OrgDetails>("sam", "GET", `/orgs/${other}`);
    const { token } = await call<{ token: string }>("sam", "POST", `/orgs/${other}/invites`, { groupId: details.groups[0]!.id });
    await call("vic", "POST", "/invites/accept", { token });
    const seen = await call<GroupUsage>("sam", "GET", `/orgs/${other}/groups/${details.groups[0]!.id}/usage?period=all`);
    expect(seen).toMatchObject({ memberCount: 2, sharingPeople: 0, usage: { tokens: 0 }, people: [] });
  });
});

describe("privacy", () => {
  const hide = () => call("sam", "PATCH", `/orgs/${orgId}`, { showsIndividuals: false });

  test("hiding individuals leaves members with totals of at least three active people", async () => {
    await hide();
    await use("vic");
    await use("sue");
    const few = await view("sue", root);
    expect(few).toMatchObject({
      areIndividualsHidden: true, activePeople: 2, usage: null, sessions: null, people: [], models: [], apps: [],
      trend: { points: [] },
    });
    expect(few.subgroups.every(({ usage, sessions, activePeople }) => activePeople === 0 || (usage === null && sessions === null))).toBe(true);
    await use("eli", { hour: "2026-12-29T10:00:00Z" });
    const enough = await view("sue", root);
    expect(enough).toMatchObject({ activePeople: 3, usage: { tokens: 3 * million }, people: [] });
    expect(enough.trend.points.filter(({ activePeople }) => activePeople > 0).map(({ usage }) => usage)).toEqual([null, null]);
    expect(JSON.stringify(enough)).not.toContain("vic");
  });

  test("managers still see individuals, but only in groups they manage", async () => {
    await hide();
    await use("vic");
    expect((await view("sam", root)).people).toHaveLength(1);
    expect((await view("eli", vision)).people).toHaveLength(1);
    expect(await view("eli", root)).toMatchObject({ people: [], usage: null });
  });

  test("a nickname hides the real name from members, but not from managers", async () => {
    await call("vic", "PUT", `/orgs/${orgId}/nickname`, { nickname: "Night Owl" });
    await use("vic");
    const [seenByMember] = (await view("sue", root)).people;
    expect(seenByMember).toMatchObject({ name: "Night Owl", nickname: null });
    expect(JSON.stringify(await view("sue", root))).not.toContain(idOf("vic"));
    expect((await view("sam", root)).people[0]).toMatchObject({ name: "vic", nickname: "Night Owl" });
    expect((await view("vic", root)).people[0]).toMatchObject({ name: "vic", nickname: "Night Owl", isMe: true });
  });

  test("a nickname cannot be someone else's name", async () => {
    await call("vic", "PUT", `/orgs/${orgId}/nickname`, { nickname: "Night Owl" });
    for (const nickname of ["ELI", "night owl"]) {
      const response = await send("PUT", `/api/v1/orgs/${orgId}/nickname`, { nickname }, { Cookie: cookies.sue! });
      expect([response.status, await response.json()]).toEqual([409, { error: "nickname_taken" }]);
    }
    await call("vic", "PUT", `/orgs/${orgId}/nickname`, { nickname: null });
    await call("sue", "PUT", `/orgs/${orgId}/nickname`, { nickname: "Night Owl" });
  });
});
