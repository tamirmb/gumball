# tokencount: architecture (v0.1)

How the product in `SPEC.md` is built. Phase 1 only, with notes where a later phase affects a choice now.

## 1. Overview

```
Employee machine                            VPS (Docker Compose)
~/.claude/projects/**/*.jsonl
        |
   collector CLI ----- HTTPS, hourly totals ----> Caddy (HTTPS)
   (local state)                                    |
                                                    v
Browser ---------- HTTPS, Google sign-in ----> app (Hono API + React site)
                                                    |
                                                    v
                                              SQLite file --> Litestream --> R2 or S3
```

- **Collector:** reads transcripts, removes duplicates, uploads hourly totals.
- **App:** one Node process that serves the API and site, and runs scheduled jobs.
- **SQLite:** the only data store. Exactly one app container may run at a time.

## 2. Stack

- **Shared:** TypeScript, pnpm workspaces, Zod, Vitest
- **Server:** Node 24, Hono, `better-sqlite3`, Drizzle, Better Auth
- **Site:** React, Vite, TanStack Router and Query, Tailwind, Recharts (with the dashboards), Playwright. Components are hand-written for now; shadcn/ui can come in when dialogs or richer controls are needed.
- **Collector:** npm CLI on Node 22.13 or later. Bundled into one file with no native modules.
- **Operations:** Docker Compose, Caddy, Litestream, GitHub Actions

```
packages/shared      upload schema, metric definitions
packages/collector   CLI: parsing, local state, sync
apps/server          API, auth, permissions, queries, jobs, migrations
apps/web             React site
deploy/              Compose file, Caddyfile, Litestream config
```

## 3. Collector

### Commands

- `login`: link this machine to an account
- `sync`: upload new totals (`--dry-run` sends nothing and shows a summary; `--dry-run --json` prints the exact payload)
- `status`: account, last sync, pending totals
- `install-hook` and `uninstall-hook`
- `logout`: revoke the device token and delete it locally

### Reading transcripts

1. Find every `.jsonl` file **recursively** under `~/.claude/projects`, or under `CLAUDE_CONFIG_DIR` if set. Subagent usage lives in nested `subagents/` folders.
2. Read each file line by line. Ignore an incomplete last line, because Claude Code may still be writing it.
3. Keep only assistant records with a `usage` block. Skip placeholder models such as `<synthetic>`.
4. Count each (message.id, requestId) once. Repeated lines keep the larger counts, and the earliest line decides the hour and session.
5. Add the record to its hourly bucket.

Unknown fields are ignored. Malformed records are counted and shown by `status`, so a format change is visible instead of silent.

### Local state

Every sync rereads all transcripts, which is simpler than tracking file positions and takes well under a second for a typical user. Three small files in the user's config directory hold the login, the last linked account, and a fingerprint of each uploaded bucket. Only new or changed buckets are sent. Losing the fingerprints is harmless, because the merge rule ignores repeats.

If a different account links the machine, only records created after that login are uploaded to it. Local test servers are exempt.

### Running automatically

Not built yet.

- **Claude Code hook (built first):** `Stop` and `SessionEnd` start a detached sync and return immediately. `Stop` syncs are limited to one every 5 minutes.
- **OS scheduler (built second):** hourly, for machines where managed settings block user hooks.

Failed uploads stay pending and are retried on the next run. A sync failure must never interrupt Claude Code.

## 4. Sync protocol

`POST /api/v1/usage`, authenticated with the device token, up to 500 buckets per request:

```json
{
  "schemaVersion": 1,
  "collectorVersion": "0.1.0",
  "parserVersion": 1,
  "buckets": [{
    "hour": "2026-12-28T15:00:00Z",
    "sessionId": "...",
    "model": "claude-opus-5-5",
    "entrypoint": "cli",
    "speed": "standard",
    "inputTokens": 2,
    "outputTokens": 1888,
    "thinkingTokens": 1552,
    "cacheReadTokens": 17691,
    "cacheWrite5mTokens": 0,
    "cacheWrite1hTokens": 23660,
    "responseCount": 1,
    "webSearchCount": 0,
    "webFetchCount": 0
  }]
}
```

The user and device come from the token, never from the payload. The response lists rejected buckets with reasons.

### Merge rule

The server stores one row per **(user, hour, session, model, entrypoint, speed)**.

- **Same parser version:** keep the larger value of each count. Transcripts only grow, so a smaller number means missing data, not a correction.
- **Newer parser version:** replace the row. The collector re-uploads only sessions whose transcripts are still on disk.
- **Older parser version:** ignore.

Repeated, late or out-of-order uploads are therefore safe. The device is stored on the row but is **not** part of the key. Otherwise, reinstalling the collector would count the last 30 days twice.

### Validation

- **Reject:** negative counts, thinking tokens above output tokens, hours in the future
- **Accept but flag for admins:** implausibly high hourly totals (with the admin pages)
- **Outdated collector:** the API supports old schema versions until they are retired, then answers "upgrade required"

## 5. Data model

Better Auth owns its tables for users, sign-in accounts, sessions and device codes. We own:

The site only speaks of groups and subgroups. In the code, a top-level group is an **org**: the boundary that keeps one company or circle of friends from seeing another's data.

- **orgs:** name, allowed Google domain (timezone comes with leaderboards)
- **org_members:** org, user, role (owner, admin, member) (pseudonym comes with leaderboards)
- **groups:** org, parent group, name, allows self-join (timezone and "shows individuals" come with leaderboards)
- **group_members:** group, user, role (admin, member)
- **invites:** org, group (the root group for a top-level invite), hashed token, expiry, remaining uses
- **devices:** user, name, hashed token, collector version, last sync, revoked date
- **device_shares:** device, org, start date (approval time, or 30 days earlier if the user chooses to include history). Leaving the org deletes the share.
- **pending_device_shares:** the choices made while approving a login, until the collector picks it up
- **usage_buckets:** the fields in section 4, plus user, device, source, flag, cost and price version

Every org gets a root group containing all of its members. Its membership is implied, not stored, and the site shows it under the org's name. Foreign keys include the org ID, so the database itself rejects links between orgs. Leaderboards and overviews are queries over a group, not stored, so "whole company" is not a special case.

Indexes on `usage_buckets`: the unique merge key, and (user, hour) for reports.

## 6. Metrics

- **Raw tokens:** input + output + cache read + cache write. Thinking tokens are already part of output, so they are displayed but never added.
- **API-equivalent cost:** each token type times its price, plus paid server tools. Stored in whole millionths of a dollar.
- **Sessions:** distinct session IDs. **Messages:** distinct model responses.
- **Active user:** at least one response in the period.

Prices live in a versioned file in the repo, by model, speed and effective date. Not built yet; arrives with leaderboards. Cost is calculated on upload, and a job recalculates affected rows when prices change. A model with no price has an empty cost and is shown as "unpriced", never as $0.

## 7. Leaderboard queries

1. Check that the viewer belongs to the org.
2. Find the group's members, including subgroups, counting each person once.
3. Turn the time window into UTC start and end times using the group's timezone.
4. Sum matching buckets from devices shared with this org, starting at each share's start date.
5. Rank, then apply pseudonyms and visibility rules **on the server**.

Trend charts sum by UTC hour in SQL, then combine hours into local days in code, which handles daylight saving changes. In timezones offset by 30 or 45 minutes, usage near midnight can land on the adjacent day.

Reports use **current** group membership. Someone in two departments counts toward both, so department totals can add up to more than the company total.

There are no pre-computed summaries at first. Add daily ones only if measured queries are slow.

## 8. Sign-in and permissions

### Website

Google sign-in through Better Auth. In the company deployment, the provider-level `hd` setting restricts sign-in to one Workspace domain, and Better Auth enforces it on the server. Matching on email suffix alone is not sufficient.

`ORG_CREATORS` lists who may create orgs, and the creator becomes the owner. An owner can let everyone in their own Workspace domain join without an invite. The domain comes from Google's ID token, never from the user.

### Collector

1. `login` starts Better Auth's device flow and opens the browser.
2. The user signs in, checks the code and answers, for each of their orgs, whether to share this device and whether to include the last 30 days. There is no default answer. It can be changed later on the site.
3. The collector polls our `/api/v1/device/token`. The server redeems the approved code itself, creates a **device token**, ends the temporary session and returns only the device token.
4. Better Auth's own `/device/token` and `/device/approve` endpoints are disabled. The first would hand the collector a **full session token**, and the second would skip the sharing choices.

A device token can only upload usage and read its own sync status. It is stored hashed on the server, and in a file only the user can read on their machine. Users can revoke it from the site.

### Who can do what

| Action | Owner | Admin | Subgroup admin | Member |
|---|---|---|---|---|
| Manage top-level settings and admins | Yes | No | No | No |
| Manage subgroups, invites and members | Yes | Yes | Own group and below | No |
| See leaderboards and overviews | Yes | Yes | Yes | Yes |
| See named individuals | Yes | Yes | Own group and below | If the group allows it |

Finer rules:

- Only org admins move groups. Deleting a group requires managing its parent, so group admins cannot delete their own.
- Org admins remove members. Only owners remove admins or other owners, and the last owner cannot leave or step down.
- Everyone in an org sees its groups and people's names. Only people who manage a group see emails and who is sharing.
- People may leave groups that allow self-join, and may always leave the org.

All checks go through one server module (`apps/server/src/access.ts`), and every org query requires an org ID. Someone outside an org gets "not found", not "forbidden".

When a group hides individuals, members also cannot see totals for fewer than 3 active people, because those would reveal someone's usage.

## 9. Site pages

- Sign-in, invite acceptance, device approval
- Group, the same page at every level: leaderboard, overview, people and invites, settings
- My usage: totals and linked devices
- Later: flagged data and CSV export for admins
- Account: data export and deletion

## 10. Scheduled jobs

These run inside the app and are safe to run twice:

- Daily: remove expired invites, sessions and device codes
- After a price update: recalculate cost

## 11. Deployment and operations

- **Release:** GitHub Actions tests, builds the image and pushes it to a registry, then the VPS pulls and restarts. This means a few seconds of downtime.
- **Migrations:** run on startup, after a local database snapshot. Each must work with the previous app version, so rollback is just running the older image.
- **Secrets:** an environment file on the VPS readable only by the deploy user.
- **Server:** key-only SSH, firewall open for SSH and web only, automatic security updates.
- **Backups:** Litestream streams continuously to a private bucket. A restore must succeed before launch and be repeated quarterly.
- **Deletion:** deleted data can remain in backups until their retention period ends. Default: 30 days.
- **Monitoring:** external check of `/healthz`, plus alerts for disk space and stale backups.
- **Logs:** never include tokens or upload bodies.

## 12. Testing priorities

- **Parser:** sanitized transcript samples covering duplicates, subagents, partial lines, truncation and unknown fields
- **Merge rule:** repeated, out-of-order and reinstalled uploads give the same totals
- **Permissions:** every row of the table above, plus cross-org access attempts
- **Time:** daylight saving changes in both directions
- **Privacy:** uploads contain only the fields in section 4

## 13. Build order

1. **Prove device login** with Better Auth and SQLite (done, `apps/server`; real Google credentials still to be tried)
2. **Collector parsing** with `sync --dry-run`, useful locally with no server (done, `packages/collector`)
3. **Upload and "my usage"** (done). Next: automatic sync through the Claude Code hook, then deploy to the VPS with backups
4. **Groups, subgroups, invites and permissions** (done)
5. **Leaderboard and overview on every group page**
6. **CSV export, data export and deletion, OS scheduler**

## 14. Known limits

- Usage is self-reported and can be faked.
- Usage older than the machine's transcript retention cannot be recovered.
- Claude Code's transcript format is internal and may change without notice.
- Dev containers, WSL and remote machines each need their own collector login.
- If a forked session copies old records and the original transcript is later deleted, those records could count under both sessions. No copied records appeared in the sample checked.
