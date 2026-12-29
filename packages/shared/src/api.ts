// Response bodies shared by the server, the site and the collector.

/** Where the collector connects unless told otherwise. */
export const DEFAULT_SERVER = "https://gumball.sh";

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
  /** Members see "Anonymous" instead of other people's names on the leaderboard. */
  anonymizesPeople: boolean;
  memberCount: number;
  /** True for owners and admins, who see the overview, the people and invites. */
  canManage: boolean;
  myNickname: string | null;
}

export interface OrgMember {
  userId: string;
  name: string;
  role: OrgRole;
  email: string;
  isSharing: boolean;
}

/** A group's one active invite. Only owners and admins get to see it. */
export interface InviteCode {
  /** Written as "ABCD-2345". */
  code: string;
  expiresAt: string;
}

export interface InvitePreview {
  orgName: string;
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
  /** What the period can be filtered by, whatever filter is active now. */
  filters: { models: string[]; apps: string[] };
  /** Null for viewers who do not manage the group. */
  overview: GroupOverview | null;
  unusualHours: UnusualHour[];
}

/** Public handles are lower case. */
export const PUBLIC_HANDLE = { pattern: "[a-z0-9]+([-_][a-z0-9]+)*", minLength: 3, maxLength: 20 };

/** Periods of the public leaderboard, all in UTC. */
export const PUBLIC_PERIODS = ["today", "week", "month", "all"] as const satisfies readonly Period[];
export type PublicPeriod = (typeof PUBLIC_PERIODS)[number];

/** Everything the public may know about someone. Think twice before adding to it. */
export interface PublicRank {
  rank: number;
  handle: string;
  /** API-equivalent US dollars, without usage that has no known price. Null when none of it has one. */
  cost: number | null;
  /** True when some of the usage has no known price, so the real cost is higher. */
  hasUnpricedUsage: boolean;
  tokens: number;
  activeDays: number;
  /** True for the viewer's own row, when signed in. */
  isMe: boolean;
}

export interface PublicLeaderboard {
  rows: PublicRank[];
  page: number;
  pageCount: number;
  /** The viewer's own row, on whatever page it is. */
  me: PublicRank | null;
}

/** When a device starts to count publicly. "unchanged" is only for devices that already count. */
export type PublicStart = "unchanged" | "now" | "30days";

/** What someone chose for the public leaderboard. Only they can see this. */
export interface PublicProfile {
  handle: string;
  /** False for someone hidden who has left. */
  isJoined: boolean;
  /** Hidden by a moderator. */
  isHidden: boolean;
  devices: { deviceId: string; sharedSince: string }[];
}
