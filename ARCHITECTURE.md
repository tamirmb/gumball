# Gumball: architecture (v0.1)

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
- **Site:** React, Vite, TanStack Router and Query, Playwright. Components and charts are hand-written. Their styles come straight from the design system in `design/` (`theme.css`, `navy.css`, `brutal.css`, then `home.css`), and `design/brutal.html` shows every part.
- **Collector:** npm CLI on Node 22.13 or later. Bundled into one file with no native modules.
- **Operations:** Docker Compose, Caddy, Litestream, GitHub Actions

```
packages/shared      upload schema, metric definitions
packages/collector   CLI: parsing, local state, sync
apps/server          API, auth, permissions, prices, queries, jobs, migrations
apps/web             React site
design/              design system: the site's styles and a sample app
deploy/              Compose file, Caddyfile, Litestream config
```

## 3. Collector

### Commands

- `setup`: `login` if needed, then `sync`, then `install-hook`, or `install-schedule` where hooks are blocked. Safe to run again.
- `login`: link this machine to an account. The server is `https://gumball.sh` unless `--server` says otherwise.
- `sync`: upload new totals (`--dry-run` sends nothing and shows a summary; `--dry-run --json` prints the exact payload)
- `status`: account, last sync, pending totals
- `install-hook` and `uninstall-hook`, `install-schedule` and `uninstall-schedule`
- `logout`: revoke the device token and delete it locally

### Installing

The collector is the npm package `gumballs`, whose command is `gumball`. `npx gumballs setup` or `bunx gumballs setup` is all most people run. The site also serves it at `/collector.tgz`, which needs no registry. For people who ask an agent to set it up, the steps are at `/SETUP.md`, from `apps/web/public/SETUP.md`.

npx and bunx run packages from a cache that can disappear, so the hook and the schedule never point there. `setup`, `install-hook` and `install-schedule` copy the program, which is a single file, to `gumball.mjs` in the user's config directory and run that copy. They always replace it. Any other command replaces it only when it is itself a newer version. The copy never downloads anything, so an update always starts with the person: `npx gumballs@latest setup`. The copy stays after `logout` and `uninstall-hook`, because a Claude Code session that is still open may run the old hook once more. Without a login it does nothing.

Background runs use the Node they were installed with. If Bun runs the collector, they use a Node on PATH, or Bun itself if there is none.

### Reading transcripts

1. Find every `.jsonl` file **recursively** under `~/.claude/projects`, or under `CLAUDE_CONFIG_DIR` if set. Subagent usage lives in nested `subagents/` folders.
2. Read each file line by line. Ignore an incomplete last line, because Claude Code may still be writing it.
3. Keep only assistant records with a `usage` block. Skip placeholder models such as `<synthetic>`.
4. Count each (message.id, requestId) once. Repeated lines keep the larger counts, and the earliest line decides the hour and session.
5. Add the record to its hourly bucket.

Unknown fields are ignored. Malformed records are counted and shown by `status`, so a format change is visible instead of silent.

### Local state

Every sync rereads all transcripts, which is simpler than tracking file positions and takes well under a second for a typical user. Small files in the user's config directory hold the login, the last linked account, a fingerprint of each uploaded bucket, and the outcome of the last automatic sync. Fingerprints belong to one device, so a sync that is still running while someone switches accounts cannot mark usage as uploaded to the new one. Syncs may overlap safely. Only new or changed buckets are sent. Losing the fingerprints is harmless, because the merge rule ignores repeats.

If a different account links the machine, only records created after that login are uploaded to it. Local test servers are exempt.

### Running automatically

- **Claude Code hook:** `install-hook` adds it to the user's Claude Code settings, following links and keeping all other settings. `Stop` and `SessionEnd` start a detached sync and return immediately. `Stop` syncs are limited to one every 5 minutes. The hook prints nothing and never fails, because its output and exit code could affect Claude Code.
- **Hourly schedule:** `install-schedule` adds a launch agent on macOS or a systemd user timer on Linux, for machines where managed settings block user hooks. `install-hook` warns about such settings when it finds them in the main managed settings file. Not available on Windows yet.

Usage from the last few minutes of a session that stays open is uploaded with its next answer or when it closes.

Failed uploads stay pending and are retried on the next run. A sync failure must never interrupt Claude Code.

## 4. Sync protocol

`POST /api/v1/usage`, authenticated with the device token, up to 500 buckets per request:

```json
{
  "schemaVersion": 1,
  "collectorVersion": "0.0.1",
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

- **Reject:** negative counts, thinking tokens above output tokens, hours in the future or before 2025
- **Refuse one by one, with a reason:** totals at least five times beyond those hints, and new rows once an account stores 200,000. The rest of the upload is kept, and stored rows can still be updated.
- **Accept but show to managers:** hours with more tokens than the responses could hold, or more than one person could use (`unusualUsage.ts`)
- **Outdated collector:** the API supports old schema versions until they are retired. Those, and collectors below the minimum in `collectorVersion.ts`, get `426 collector_outdated`. The collector then says how to update, also in `status` after an automatic sync.

## 5. Data model

Better Auth owns its tables for users, sign-in accounts, sessions and device codes. We own:

The site only speaks of groups. In the code, a group is an **org**: the boundary that keeps one company or circle of friends from seeing another's data.

- **orgs:** name, optional custom address, allowed Google domain, timezone, whether members see individuals, whether names are hidden
- **org_members:** org, user, role (owner, admin, member), nickname
- **invite_codes:** org, readable code, expiry. At most one per org.
- **devices:** user, name, hashed token, collector version, last sync, revoked date
- **device_shares:** device, org, start date (approval time, or 30 days earlier if the user chooses to include history). Leaving the org deletes the share.
- **pending_device_shares:** the choices made while approving a login, until the collector picks it up
- **public_profiles:** who is on the public leaderboard: user, handle, joined date, hidden date. Someone who leaves while hidden keeps a row, so that joining again does not unhide them.
- **public_devices:** the devices that count publicly, and since when
- **public_daily_usage:** what counts publicly per user, UTC day, model and speed, derived from `usage_buckets`
- **usage_buckets:** the fields in section 4, plus user, device, source and parser version

Group leaderboards and overviews are queries over an org's members, not stored. Subgroups were removed in migration `0006`, which dropped the `groups` and `group_members` tables. Adding them back means new tables and a new migration.

Indexes on `usage_buckets`: the unique merge key, and (user, hour) for reports.

## 6. Metrics

- **Raw tokens:** input + output + cache read + cache write. Thinking tokens are already part of output, so they are displayed but never added.
- **API-equivalent cost:** each token type times its published price, plus web searches.
- **Sessions:** distinct session IDs. **Messages:** distinct model responses.
- **Active user:** at least one response in the period.

Prices live in `apps/server/src/pricing.ts`, by model and speed. Cost is calculated when a page is viewed, not stored, so correcting a price needs no recalculation. A new model needs a line in that file. Until then its usage is shown as "unpriced", never as $0. If the price of an existing model ever changes, the file needs effective dates, or past usage would be repriced.

## 7. Leaderboard queries

1. Check that the viewer belongs to the org.
2. Find the org's members.
3. Turn the time window into UTC start and end times using the org's timezone.
4. Sum matching buckets from devices shared with this org, starting with the first full hour after sharing began.
5. Apply the model and app filters, if any.
6. Apply nicknames and visibility rules **on the server**. The site ranks what it receives, so switching metric needs no request.

Trend charts sum by UTC hour in SQL, then combine hours into local hours, days or months in code, which handles daylight saving changes. In timezones offset by 30 or 45 minutes, usage near midnight can land on the adjacent day.

Reports use **current** membership: someone who leaves drops out of past periods too.

Groups have no pre-computed summaries. With 100 people and 400,000 rows (about a year), the last 30 days take about 0.25 seconds and all time takes about 2 seconds, during which other requests wait. Add daily summaries when that is no longer good enough.

### Public leaderboard

`publicLeaderboard.ts` ranks from `public_daily_usage`, so a public view never reads `usage_buckets`. Whenever someone uploads, joins, leaves, or changes or deletes a device, `publicUsage.ts` counts the affected days again from the buckets. It never adds differences, because a newer parser can lower a count. Hours flagged by `unusualUsage.ts` are left out. Costs are calculated when the page is viewed, as everywhere else.

With 1,000 people and a year of daily use, adding up all time takes about 0.6 seconds and a month under 0.1. The sums are therefore kept in memory for a minute. Who is listed, under which handle, and who is hidden is read every time.

Only the fields of `PublicRank` ever leave the server. To hide someone, run this next to the app:

```
docker compose exec app node --import tsx src/moderate.ts hide <handle>      # or: unhide <handle>, list
```

Someone who deletes their whole account while hidden is forgotten, and could return with a new one.

## 8. Sign-in and permissions

### Website

Google sign-in through Better Auth. The public site accepts any Google account. In a private company deployment, the provider-level `hd` setting restricts sign-in to one Workspace domain, and Better Auth enforces it on the server. Matching on email suffix alone is not sufficient.

`ORG_CREATORS` lists who may create orgs, and the creator becomes the owner. An owner can let everyone in their own Workspace domain join without an invite. The domain comes from Google's ID token, never from the user.

An org can have a custom address, such as `/groups/acme`, set when creating it or later by an owner. It is unique and works in place of the org ID in every org route. After a change the old address stops working and anyone can take it. Links by ID always work. The IDs of orgs are 24 random lowercase letters and digits, and addresses are at most 20 characters, so neither can be mistaken for the other.

Each org has at most one invite code: 8 random characters that work for 7 days, for any number of people. When a manager looks and it has expired, a new one takes its place. Managers can also replace it at any time, which ends the old one at once. The org is the table's primary key, so two codes can never be active together.

Unlike device tokens, invite codes are stored readable, so managers can look the current one up again. The price is that anyone who can read the database or a backup could join a group until its code expires. New members see only what members may see, and managers see who joined. A code is also short enough to guess at, about 850 billion possibilities, so the invite routes need a rate limit.

`apps/server/src/features.ts` decides who has extras like the custom address. Everyone has them today. A paywall only needs to change the answer there: the API then refuses with `upgrade_required`, and the site hides the inputs. Existing addresses keep working.

### Collector

1. `login` starts Better Auth's device flow and opens the browser.
2. The user signs in, checks the code and answers, for each of their orgs, whether to share this device and whether to include the last 30 days. There is no default answer. It can be changed later on the site.
3. The collector polls our `/api/v1/device/token`. The server redeems the approved code itself, creates a **device token**, ends the temporary session and returns only the device token.
4. Better Auth's own `/device/token` and `/device/approve` endpoints are disabled. The first would hand the collector a **full session token**, and the second would skip the sharing choices.

A device token can only upload usage and read its own sync status. It is stored hashed on the server, and in a file only the user can read on their machine. Users can revoke it from the site.

### Limits

`apps/server/src/rateLimit.ts` limits requests under `/api/v1`, counted in memory because one app container runs at a time. Too many get a 429 with `Retry-After`. Better Auth limits `/api/auth` itself.

- **By address:** everything, including failed sign-ins, with lower limits for collector logins, invites and public pages. Sized for an office behind one address. The address comes from the `X-Forwarded-For` header that Caddy sets. IPv6 addresses count per /64.
- **By device:** uploads and status.
- **By person:** everything else, with lower limits for reports, invite attempts and creating groups.

One account can own 20 groups and hold 100 devices. Linking a new device removes unlinked ones that have no usage.

### Who can do what

| Action | Owner | Admin | Member |
|---|---|---|---|
| Manage settings and admins, delete the group | Yes | No | No |
| Manage invites and members | Yes | Yes | No |
| See the leaderboard | Yes | Yes | If the owner allows it |
| See the overview, the member list and the CSV export | Yes | Yes | No |
| See real names behind nicknames and hidden names | Yes | Yes | No |

Finer rules:

- Deleting a group takes its invites and sharing with it, and needs its name typed out. Usage stays, because it belongs to the people.
- Org admins remove members. Only owners remove admins or other owners, and the last owner cannot leave or step down. Removing someone also ends the invite code. Leaving does not.
- Only owners and admins see the overview, the member list, emails and who is sharing. The server leaves that data out for members, not just the site.
- People may always leave the org.

All checks go through one server module (`apps/server/src/access.ts`), and every org query requires an org ID. Someone outside an org gets "not found", not "forbidden".

The owner decides whether members see each person's usage. When they do not, members get no usage at all, not even the list of models and apps used, because with few people that could single someone out.

Anyone can set a nickname that members see on leaderboards instead of their name. Managers see both. In a very small group it may be obvious who it is.

The owner can hide names on the leaderboard: members then see "Anonymous" for everyone but themselves, while owners and admins still see names.

## 9. Site pages

- Home page for signed-out visitors at `/`, which shows My usage once signed in. Its numbers are made up and marked as samples.
- Privacy policy and terms. What only the operator knows is in `apps/web/src/legal.ts`.
- Sign-in, invite acceptance, device approval
- Public leaderboard, which needs no sign-in, and joining or leaving it
- Group: leaderboard, overview, people and invites, settings. Members only get the leaderboard and their own settings.
- My usage: totals, models with an image to share, and linked devices
- My groups: every group you are in or can join, and creating a new one
- CSV export for managers: one line per person, day, model and app
- Account: data export and deletion

## 10. Scheduled jobs

These run inside the app and are safe to run twice:

- Daily: remove expired invite codes, sessions and device codes, and database copies older than 30 days

## 11. Deployment and operations

Steps are in `deploy/README.md`.

- **Release:** GitHub Actions tests, builds the image and pushes it to GitHub's registry, then someone pulls it on the VPS and restarts. The VPS can also build the image itself. Either way, there are a few seconds of downtime.
- **Migrations:** run on startup, after a local database snapshot. Each must work with the previous app version, so rollback is just running the older image.
- **Secrets:** an environment file on the VPS readable only by the deploy user.
- **Server:** key-only SSH, firewall open for SSH and web only, automatic security updates.
- **Backups:** Litestream streams continuously to a private bucket. An empty server restores the latest backup by itself, and the app does not start if the bucket cannot be reached. A restore must succeed before launch and be repeated quarterly.
- **Deletion:** people can delete a device with its usage, or their whole account. A group they alone belong to goes with it. The only owner of a group with other members has to hand it over first. Deleted data can remain in backups until their retention period ends. Default: 30 days.
- **Monitoring:** external check of `/healthz` and a disk alert, both set up outside this repository. Nothing warns about stale backups yet.
- **Logs:** never include tokens or upload bodies.

## 12. Testing priorities

- **Parser:** sanitized transcript samples covering duplicates, subagents, partial lines, truncation and unknown fields
- **Merge rule:** repeated, out-of-order and reinstalled uploads give the same totals
- **Permissions:** every row of the table above, plus cross-org access attempts
- **Time:** daylight saving changes in both directions
- **Reports:** every breakdown adds up to the same total, nobody counts twice, and nothing from before sharing appears
- **Privacy:** uploads contain only the fields in section 4

## 13. Build order

1. **Prove device login** with Better Auth and SQLite (done, `apps/server`; real Google credentials still to be tried)
2. **Collector parsing** with `sync --dry-run`, useful locally with no server (done, `packages/collector`)
3. **Upload, "my usage" and automatic sync through the Claude Code hook** (done)
4. **Groups, invites and permissions** (done; subgroups were built, then removed for now)
5. **Leaderboard and overview on every group page** (done)
6. **Filters, CSV export, data export and deletion, hourly schedule** (done)
7. **Deployment** (built and rehearsed locally; needs a server, domain, Google client and bucket)

## 14. Known limits

- Usage is self-reported and can be faked.
- Claude Haiku 5.5 costs five times as much for prompts over 100,000 tokens. Hourly totals do not show prompt sizes, so those requests are underestimated.
- Batch discounts, regional surcharges and cloud provider prices are not considered.
- Usage older than the machine's transcript retention cannot be recovered.
- Claude Code's transcript format is internal and may change without notice.
- Dev containers, WSL and remote machines each need their own collector login.
- If a forked session copies old records and the original transcript is later deleted, those records could count under both sessions. No copied records appeared in the sample checked.
