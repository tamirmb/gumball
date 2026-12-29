// Decides which collectors are too old to upload. They cannot be updated from here,
// so they get an answer that tells the person what to do.
import { compareVersions, UPLOAD_SCHEMA_VERSION } from "@gumball/shared";
import * as z from "zod";

/** Raise this when older collectors send numbers that can no longer be trusted. */
const OLDEST_COLLECTOR_VERSION = "0.0.1";

/** Reads only the versions, because the rest of an old upload may look different. */
const versions = z.object({ schemaVersion: z.int(), collectorVersion: z.string() });

export function isCollectorOutdated(upload: unknown): boolean {
  const { success, data } = versions.safeParse(upload);
  return (
    success &&
    (data.schemaVersion < UPLOAD_SCHEMA_VERSION || compareVersions(data.collectorVersion, OLDEST_COLLECTOR_VERSION) < 0)
  );
}
