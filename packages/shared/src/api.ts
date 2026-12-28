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
}
