import type { GroupSummary } from "@tokencount/shared";
import { Link, useParams } from "@tanstack/react-router";
import { ErrorMessage } from "./components.js";
import { SubgroupSettings, TopLevelSettings } from "./GroupSettings.js";
import { Invites } from "./Invites.js";
import { Layout } from "./Layout.js";
import { SubgroupPeople, TopLevelPeople } from "./People.js";
import { describeError, useDevices, useOrg } from "./queries.js";
import { Subgroups } from "./Subgroups.js";

/** The groups above this one, starting at the top-level group. */
function listAncestors(groups: GroupSummary[], group: GroupSummary): GroupSummary[] {
  const parent = groups.find(({ id }) => id === group.parentId);
  return parent ? [...listAncestors(groups, parent), parent] : [];
}

/** One page for every group. Without a group ID it shows the top-level group. */
export function GroupPage() {
  const { orgId, groupId } = useParams({ strict: false }) as { orgId: string; groupId?: string };
  const org = useOrg(orgId);
  const devices = useDevices();
  if (org.isPending) return <Layout>{null}</Layout>;
  if (org.isError) return <Layout><ErrorMessage>{describeError(org.error)}</ErrorMessage></Layout>;
  const { groups } = org.data;
  const group = groups.find(({ id, parentId }) => (groupId ? id === groupId : parentId === null));
  if (!group) return <Layout><ErrorMessage>This group does not exist.</ErrorMessage></Layout>;
  const isTopLevel = group.parentId === null;
  const isSharing = devices.data?.some((device) => device.sharedWith.some((share) => share.orgId === orgId));
  return (
    // Remounting per group keeps half-typed names and new invite links from carrying over.
    <Layout key={group.id}>
      <div className="space-y-2">
        {!isTopLevel && (
          <nav aria-label="Parent groups" className="flex flex-wrap gap-2 text-sm">
            {listAncestors(groups, group).map((ancestor, index) => (
              <span key={ancestor.id} className="flex gap-2">
                {index > 0 && "/"}
                {ancestor.parentId === null ? (
                  <Link to="/groups/$orgId" params={{ orgId }} className="underline">
                    {ancestor.name}
                  </Link>
                ) : (
                  <Link to="/groups/$orgId/$groupId" params={{ orgId, groupId: ancestor.id }} className="underline">
                    {ancestor.name}
                  </Link>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-2xl font-semibold">{group.name}</h1>
        {devices.isSuccess && !isSharing && (
          <p className="text-sm">
            You are not sharing any usage with {org.data.name} yet.{" "}
            <a className="underline" href="/#devices">
              Choose which devices to share
            </a>
          </p>
        )}
      </div>
      <Subgroups orgId={orgId} groups={groups} parent={group} />
      {isTopLevel ? <TopLevelPeople org={org.data} /> : <SubgroupPeople org={org.data} group={group} />}
      {group.canManage && <Invites orgId={orgId} groupId={group.id} />}
      {isTopLevel && org.data.role === "owner" && <TopLevelSettings org={org.data} />}
      {!isTopLevel && group.canManage && <SubgroupSettings org={org.data} group={group} />}
    </Layout>
  );
}
