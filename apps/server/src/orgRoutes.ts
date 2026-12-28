import { GROUP_ADDRESS, PERIODS, type UsageQuery } from "@tokencount/shared";
import { Hono, type MiddlewareHandler } from "hono";
import * as z from "zod";
import { loadAccess } from "./access.js";
import type { AppDatabase } from "./db/database.js";
import { forbidden, RequestError } from "./errors.js";
import { requireFeature } from "./features.js";
import { describeGroupUsage, exportGroupUsage } from "./groupUsage.js";
import * as orgs from "./orgs.js";
import { isTimezone } from "./periods.js";

export type UserEnvironment = { Variables: { user: orgs.SignedInUser } };

const name = z.string().trim().min(1).max(100);
const address = z
  .string()
  .trim()
  .toLowerCase()
  .min(GROUP_ADDRESS.minLength)
  .max(GROUP_ADDRESS.maxLength)
  .regex(new RegExp(`^${GROUP_ADDRESS.pattern}$`));
const id = z.string().min(1).max(100);
const timezone = z.string().max(100).refine(isTimezone);
const orgRole = z.enum(["owner", "admin", "member"]);
const groupRole = z.enum(["admin", "member"]);
const label = z.string().min(1).max(200).optional();
// The limits keep a mistyped year from producing centuries of empty days.
const day = z.iso.date().refine((value) => value >= "2025-01-01" && value < "2100-01-01");
const usageQuery = z.union([
  z.strictObject({ period: z.enum(PERIODS), model: label, app: label }),
  z.strictObject({ from: day, to: day, model: label, app: label }).refine(({ from, to }) => from <= to),
]);
const inviteToken = z.strictObject({ token: z.string().min(1).max(200) });

export async function readBody<Schema extends z.ZodType>(
  context: { req: { json(): Promise<unknown> } },
  schema: Schema,
): Promise<z.infer<Schema>> {
  const body = schema.safeParse(await context.req.json().catch(() => null));
  if (!body.success) throw new RequestError(400, "invalid_request");
  return body.data;
}

function readUsageQuery(parameters: Record<string, string | undefined>): UsageQuery {
  const query = usageQuery.safeParse(parameters);
  if (!query.success) throw new RequestError(400, "invalid_request");
  return query.data;
}

export function createOrgRoutes(
  database: AppDatabase,
  requireUser: MiddlewareHandler<UserEnvironment>,
  canCreateOrg: (email: string) => boolean,
) {
  const routes = new Hono<UserEnvironment>();
  for (const path of ["/me", "/orgs", "/orgs/*", "/invites/*"]) routes.use(path, requireUser);

  const accessFor = (context: { get(key: "user"): orgs.SignedInUser }, orgId: string) =>
    loadAccess(database, orgId, context.get("user").id);

  routes.get("/me", (context) => {
    const me = context.get("user");
    return context.json(orgs.describeMe(database, me, canCreateOrg(me.email)));
  });

  routes.post("/orgs", async (context) => {
    const me = context.get("user");
    if (!canCreateOrg(me.email)) throw forbidden();
    const input = await readBody(context, z.strictObject({ name, address: address.optional(), timezone: timezone.optional() }));
    if (input.address) requireFeature(me, "customAddress");
    return context.json(orgs.createOrg(database, me.id, input), 201);
  });

  routes.get("/orgs/:orgId", (context) =>
    context.json(orgs.describeOrg(database, accessFor(context, context.req.param("orgId")))),
  );

  routes.patch("/orgs/:orgId", async (context) => {
    const changes = await readBody(
      context,
      z.strictObject({
        name: name.optional(),
        address: address.nullable().optional(),
        allowDomainJoin: z.boolean().optional(),
        timezone: timezone.optional(),
        showsIndividuals: z.boolean().optional(),
        anonymizesPeople: z.boolean().optional(),
      }),
    );
    orgs.updateOrg(database, accessFor(context, context.req.param("orgId")), context.get("user"), changes);
    return context.body(null, 204);
  });

  routes.delete("/orgs/:orgId", async (context) => {
    const input = await readBody(context, z.strictObject({ name: z.string() }));
    orgs.deleteOrg(database, accessFor(context, context.req.param("orgId")), input.name);
    return context.body(null, 204);
  });

  routes.put("/orgs/:orgId/nickname", async (context) => {
    const { nickname } = await readBody(context, z.strictObject({ nickname: name.nullable() }));
    orgs.setNickname(database, accessFor(context, context.req.param("orgId")), nickname);
    return context.body(null, 204);
  });

  routes.post("/orgs/:orgId/join", (context) => {
    orgs.joinOrgByDomain(database, context.req.param("orgId"), context.get("user"));
    return context.body(null, 204);
  });

  routes.get("/orgs/:orgId/members", (context) =>
    context.json(orgs.listOrgMembers(database, accessFor(context, context.req.param("orgId")))),
  );

  routes.patch("/orgs/:orgId/members/:userId", async (context) => {
    const { role } = await readBody(context, z.strictObject({ role: orgRole }));
    const access = accessFor(context, context.req.param("orgId"));
    orgs.setOrgRole(database, access, context.req.param("userId"), role);
    return context.body(null, 204);
  });

  routes.delete("/orgs/:orgId/members/:userId", (context) => {
    const access = accessFor(context, context.req.param("orgId"));
    orgs.removeOrgMember(database, access, context.req.param("userId"));
    return context.body(null, 204);
  });

  routes.post("/orgs/:orgId/groups", async (context) => {
    const input = await readBody(context, z.strictObject({ name, parentId: id }));
    const access = accessFor(context, context.req.param("orgId"));
    return context.json(orgs.createGroup(database, access, input), 201);
  });

  routes.patch("/orgs/:orgId/groups/:groupId", async (context) => {
    const changes = await readBody(
      context,
      z.strictObject({
        name: name.optional(),
        allowSelfJoin: z.boolean().optional(),
        anonymizesPeople: z.boolean().optional(),
        parentId: id.optional(),
      }),
    );
    const access = accessFor(context, context.req.param("orgId"));
    orgs.updateGroup(database, access, context.req.param("groupId"), changes);
    return context.body(null, 204);
  });

  routes.delete("/orgs/:orgId/groups/:groupId", (context) => {
    const access = accessFor(context, context.req.param("orgId"));
    orgs.deleteGroup(database, access, context.req.param("groupId"));
    return context.body(null, 204);
  });

  routes.post("/orgs/:orgId/groups/:groupId/join", (context) => {
    const access = accessFor(context, context.req.param("orgId"));
    orgs.joinGroup(database, access, context.req.param("groupId"));
    return context.body(null, 204);
  });

  routes.get("/orgs/:orgId/groups/:groupId/usage", (context) => {
    const { orgId, groupId } = context.req.param();
    return context.json(describeGroupUsage(database, accessFor(context, orgId), groupId, readUsageQuery(context.req.query())));
  });

  routes.get("/orgs/:orgId/groups/:groupId/usage.csv", (context) => {
    const { orgId, groupId } = context.req.param();
    const csv = exportGroupUsage(database, accessFor(context, orgId), groupId, readUsageQuery(context.req.query()));
    return context.body(csv, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="usage.csv"',
    });
  });

  routes.get("/orgs/:orgId/groups/:groupId/members", (context) => {
    const access = accessFor(context, context.req.param("orgId"));
    return context.json(orgs.listGroupMembers(database, access, context.req.param("groupId")));
  });

  routes.put("/orgs/:orgId/groups/:groupId/members/:userId", async (context) => {
    const { role } = await readBody(context, z.strictObject({ role: groupRole }));
    const { orgId, groupId, userId } = context.req.param();
    orgs.setGroupMember(database, accessFor(context, orgId), groupId, userId, role);
    return context.body(null, 204);
  });

  routes.delete("/orgs/:orgId/groups/:groupId/members/:userId", (context) => {
    const { orgId, groupId, userId } = context.req.param();
    orgs.removeGroupMember(database, accessFor(context, orgId), groupId, userId);
    return context.body(null, 204);
  });

  routes.get("/orgs/:orgId/invites", (context) =>
    context.json(orgs.listInvites(database, accessFor(context, context.req.param("orgId")))),
  );

  routes.post("/orgs/:orgId/invites", async (context) => {
    const input = await readBody(
      context,
      z.strictObject({
        groupId: id,
        expiresInDays: z.int().min(1).max(30).default(7),
        maxUses: z.int().min(1).max(500).default(25),
      }),
    );
    const access = accessFor(context, context.req.param("orgId"));
    return context.json(orgs.createInvite(database, access, input), 201);
  });

  routes.delete("/orgs/:orgId/invites/:inviteId", (context) => {
    const access = accessFor(context, context.req.param("orgId"));
    orgs.deleteInvite(database, access, context.req.param("inviteId"));
    return context.body(null, 204);
  });

  routes.post("/invites/preview", async (context) => {
    const { token } = await readBody(context, inviteToken);
    return context.json(orgs.previewInvite(database, token));
  });

  routes.post("/invites/accept", async (context) => {
    const { token } = await readBody(context, inviteToken);
    return context.json(orgs.acceptInvite(database, token, context.get("user").id));
  });

  return routes;
}
