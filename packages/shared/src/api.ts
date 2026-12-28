// Response bodies shared by the server, the site and the collector.

export interface LinkedDevice {
  deviceId: string;
  deviceToken: string;
  accountEmail: string;
}

export interface CollectorStatus {
  deviceId: string;
  deviceName: string;
  accountEmail: string;
  lastSyncAt: string | null;
}

export interface UploadResult {
  accepted: number;
  /** Position in the uploaded list, with the reason it was not stored. */
  rejected: { index: number; reason: string }[];
}

export interface HourlyUsage {
  hour: string;
  model: string;
  entrypoint: string;
  speed: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  responseCount: number;
}

export interface DeviceSummary {
  id: string;
  name: string;
  createdAt: string;
  lastSyncAt: string | null;
  /** An unlinked device stays listed while its past usage is still shared. */
  isLinked: boolean;
  sharedWith: { orgId: string; sharedSince: string }[];
}

export type OrgRole = "owner" | "admin" | "member";
export type GroupRole = "admin" | "member";

export interface Me {
  canCreateOrg: boolean;
  orgs: { id: string; name: string; role: OrgRole }[];
  /** Orgs that accept this person's Google Workspace domain. */
  joinableOrgs: { id: string; name: string }[];
}

export interface GroupSummary {
  id: string;
  /** Null only for the root group, which contains everyone. */
  parentId: string | null;
  name: string;
  allowSelfJoin: boolean;
  /** Counts people in subgroups too, each person once. */
  memberCount: number;
  myRole: GroupRole | null;
  canManage: boolean;
}

export interface OrgDetails {
  id: string;
  name: string;
  role: OrgRole;
  allowedDomain: string | null;
  groups: GroupSummary[];
}

export interface OrgMember {
  userId: string;
  name: string;
  role: OrgRole;
  /** Only present for viewers who manage at least one group. */
  email?: string;
  isSharing?: boolean;
}

export interface GroupMember {
  userId: string;
  name: string;
  role: GroupRole;
}

export interface InviteSummary {
  id: string;
  groupId: string;
  expiresAt: string;
  remainingUses: number;
}

export interface InvitePreview {
  orgName: string;
  /** Null when the invite is for the org as a whole. */
  groupName: string | null;
}
