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
  /** An unlinked device stays listed until its past usage is deleted. */
  isLinked: boolean;
  sharedWith: { orgId: string; sharedSince: string }[];
}

export type OrgRole = "owner" | "admin" | "member";
export type GroupRole = "admin" | "member";

/**
 * What a group's custom address may look like. The length keeps it shorter than
 * a group ID (24 characters), so an address can never be mistaken for another group's ID.
 */
export const GROUP_ADDRESS = { pattern: "[a-z0-9]+(-[a-z0-9]+)*", minLength: 3, maxLength: 20 };

/** Extras this person has. Each one could need a paid plan one day. */
export interface Features {
  customAddress: boolean;
}

export interface Me {
  canCreateOrg: boolean;
  features: Features;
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
  /** Set on this group itself. A group above it can also hide names here. */
  anonymizesPeople: boolean;
  /** Counts people in subgroups too, each person once. */
  memberCount: number;
  myRole: GroupRole | null;
  canManage: boolean;
}

export interface OrgDetails {
  id: string;
  name: string;
  /** Stands in for the ID in links to the group. Owners can change or remove it. */
  address: string | null;
  role: OrgRole;
  allowedDomain: string | null;
  timezone: string;
  /** When off, only managers see each person's usage. */
  showsIndividuals: boolean;
  myNickname: string | null;
  groups: GroupSummary[];
}

export interface OrgMember {
  userId: string;
  name: string;
  role: OrgRole;
  email: string;
  isSharing: boolean;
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

export const PERIODS = ["today", "week", "month", "30days", "all"] as const;
export type Period = (typeof PERIODS)[number];

/** Which usage to look at: a named period, or whole days in the group's timezone, both included. */
export type UsageQuery = ({ period: Period } | { from: string; to: string }) & { model?: string; app?: string };

/** An hour of someone's usage that is too high to be true. Only managers see these. */
export interface UnusualHour {
  name: string;
  hour: string;
  reason: "too_much_per_response" | "too_much_per_hour";
  tokens: number;
  responses: number;
}

export interface UsageTotals {
  /** API-equivalent US dollars. Leaves out usage without a known price. */
  cost: number;
  unpricedTokens: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  responses: number;
}

export interface PersonUsage {
  /**
   * The nickname, if this person has one and the viewer does not manage the group,
   * or "Anonymous" when the group hides names from this viewer.
   */
  name: string;
  /** Only present for managers and the person themselves. */
  nickname: string | null;
  isMe: boolean;
  activeDays: number;
  sessions: number;
  usage: UsageTotals;
}

export interface SubgroupUsage {
  /** Null, like the name, for people who are in none of the subgroups. */
  id: string | null;
  name: string | null;
  memberCount: number;
  activePeople: number;
  /** Null, like the usage, when too few people were active to show totals without revealing them. */
  sessions: number | null;
  usage: UsageTotals | null;
}

/** The whole group's totals, trend and mix. Only for people who manage the group. */
export interface GroupOverview {
  memberCount: number;
  sharingPeople: number;
  activePeople: number;
  sessions: number;
  usage: UsageTotals;
  trend: {
    unit: "hour" | "day" | "month";
    /** Steps are local times, such as "2026-12-28 15", "2026-12-28" or "2026-12". */
    points: { step: string; activePeople: number; usage: UsageTotals }[];
  };
  models: { name: string; usage: UsageTotals }[];
  apps: { name: string; usage: UsageTotals }[];
}

export interface GroupUsage {
  timezone: string;
  /** True when this viewer may not see each person's usage. */
  areIndividualsHidden: boolean;
  /** True when this viewer sees "Anonymous" in place of everyone else's name. */
  arePeopleAnonymous: boolean;
  people: PersonUsage[];
  /** Someone in two subgroups counts toward both. */
  subgroups: SubgroupUsage[];
  /** What the period can be filtered by, whatever filter is active now. */
  filters: { models: string[]; apps: string[] };
  /** Null for viewers who do not manage the group. */
  overview: GroupOverview | null;
  unusualHours: UnusualHour[];
}
