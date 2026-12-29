# Gumball: product spec (v0.1)

Group leaderboards for coding agent usage. The first customer is an internal company deployment, followed later by a public spin-off for friends and online groups.

## Goals and phasing

- **Phase 1 (MVP):** company visibility. Group leaderboards and dashboards for the Claude suite, with data from local log parsing. Hosted on a VPS.
- **Phase 2:** public competition. One public leaderboard of individuals (built), later engagement features.
- **Later:** OpenTelemetry ingest, other agents (Codex, OpenCode, Cursor, Gemini CLI), vendor admin API connectors, personal heatmap, self-hosted release.

## Design constraints

- **Multi-tenant from day one.** A user identity exists independently of any group, so the same person can later join their company and a friends group.
- **Self-hostable later.** No hard dependency on a proprietary cloud service. Everything runs in containers, with a standard database, config through env vars, and generic OIDC for auth.
- **Numbers only.** No prompts, code, file contents or raw paths ever leave the user's machine.
- **The server is the source of truth for cost.** The client sends token counts. The server computes cost from a versioned model price table.

## Data source (Phase 1)

- **Claude suite:** Claude Code CLI, the VS Code and JetBrains extensions, Claude Code sessions in the desktop app, and Agent SDK apps. All of these write JSONL transcripts to `~/.claude/projects/`. The `entrypoint` field tells them apart.
- **Fields used from each assistant record:**
  - timestamp
  - sessionId
  - requestId
  - message.id
  - model
  - entrypoint
  - version
  - usage: input, output, cache_read, cache_creation (5m/1h), thinking tokens, web search and fetch counts
- **Duplicate removal:** the client keys records on (message.id, requestId) before aggregating, so duplicate transcript entries never double count.
- **Upload granularity:** aggregates only, never per-request records.
  - **Bucket key:** (user, UTC hour, sessionId, model, entrypoint, speed). The device is recorded but is not part of the key, so reinstalling the collector cannot double count.
  - **Values per bucket:**
    - token sums by type
    - message count
    - web search count and web fetch count
  - **Why UTC hours rather than days:** group-timezone windows like "today" stay correct.
  - **Idempotent upsert:** the client sends whole bucket totals, and the server keeps the larger value for the same key (see `ARCHITECTURE.md` for parser upgrades). Re-runs therefore never double count.
  - **Deleted transcripts:** the collector keeps local state of what it has already counted, so a cleaned-up transcript never shrinks or erases a stored bucket.
- **Project identity:** excluded by default. An optional salted hash of the cwd allows per-project grouping without revealing names.
- **Out of scope:**
  - claude.ai and desktop chat usage
  - Claude Code on the web (cloud sessions write no local logs)

## Collector CLI

- One-command install: `npx gumballs setup`. It uses a browser or device-code flow and links the device to the user.
- `sync` uploads new records since the last cursor. On first run it backfills whatever transcripts are still on disk. Claude Code deletes old ones (30 days by default, `cleanupPeriodDays`), so earlier history is not recoverable.
- Automatic sync through a Claude Code `SessionEnd`/`Stop` hook, with a periodic scheduled job as a fallback.
- `--dry-run` sends nothing and shows a summary by day or hour. Adding `--json` prints exactly what would be sent.
- Supports several devices per user. Open source so it can be audited.

## Core entities

- **User:** identity, devices, display name, and privacy settings.
- **Group:** the only thing people create, such as a company or a circle of friends. Groups never see each other's data. Subgroups (departments and teams) are left out for now and may come back later.
- **Leaderboard and overview:** parts of a group's page, not things to create, name or save.
- **Usage bucket:** hourly aggregated usage for one session, model and entrypoint. Tied to a user and a device, and tagged with its source.

## Authentication

- **MVP:** Google sign-in only, via OIDC. Domain restriction uses the Google Workspace hosted-domain (`hd`) claim.
- **Collector devices:** a device-code flow tied to the signed-in Google account. It issues a revocable per-device token.
- **Extensibility:** auth stays behind a generic OIDC layer, so Microsoft and others can be added later and self-hosted installs can bring their own provider.

## Group features (MVP focus)

- **Group management:**
  - create groups, one temporary invite code per group (also as a link), and domain-restricted auto-join
  - optional custom address for a group, chosen when creating it or later in its settings. Free for now, but built so it can become a paid feature.
  - No CSV import or directory sync in the MVP.
- **Roles:** owner, admin and member of a group.
- **Leaderboard on the group page:**
  - **Order:** by API-equivalent cost, with raw tokens in the next column. The overview can switch its charts between the two.
  - **Token breakdown:** split by type (input, output, cache read, cache write, reasoning).
  - **Time windows:** today, this week, this month, last 30 days or all time, in the group's timezone. Or any range of days.
  - **Filters:** by entrypoint (CLI, VS Code, desktop, and so on) and by model.
- **Overview on the group page, for its owners and admins:**
  - totals and trend over time
  - adoption: active users out of members, per day and per week
  - entrypoint mix and model mix
  - sessions, messages and active days per member
- **Visibility (MVP):** everyone in a group can open its page. Nobody else can.
- **Member privacy:**
  - opt in once per device and group, when linking the device.
  - sharing starts at approval, with a checkbox to include the previous 30 days
  - optional nickname, shown to members instead of the real name
  - a setting for whether members see the leaderboard at all (owners and admins always do)
  - a setting to show members "Anonymous" instead of names on the leaderboard (owners, admins and the person themselves still see names)
- **Admin reporting:** CSV export.
- **Data trust:** every record carries a source label (self-reported log). Anomaly flags catch impossible rates. Future timestamps and totals far beyond any doubt are refused.
- **Account controls:** data export, and deletion of devices, accounts and data.

## Public leaderboard

- One board for individuals, which anyone can view without signing in. It never shows groups or who is in them.
- **Joining is a separate opt-in.** Sharing with a group does not put anyone on it. People choose a unique handle, which devices count, and whether to include the previous 30 days. Devices linked later do not count until chosen.
- **Shown to everyone:** rank, handle, API-equivalent cost, tokens and active days. Nothing else.
- **Periods:** today, this week, this month and all time, in UTC.
- **Leaving** takes effect immediately.
- **Trust:** labeled as self-reported. Hours that cannot be right do not count, and a moderator can hide people.

## Minimal personal view (MVP)

- A plain "my usage" page so users can check that their data synced correctly: totals by day, entrypoint and model, plus the list of linked devices.
- The calendar heatmap and richer personal stats are deferred.

## Deferred

- Personal heatmap and streaks
- Budgets and budget alerts
- Engagement: Slack/Teams digests, badges, records, share cards
- OpenTelemetry ingest
- Non-Claude agents
- Vendor admin API connector
- Unlisted leaderboards, and public ones for groups
- Saved leaderboard views
- Self-hosted packaging

## Resolved decisions

- claude.ai and desktop chat: not counted.
- Claude Code on the web: excluded from the MVP.
- Upload granularity: aggregated buckets (hourly, see Data source).
- Departments: left out for now. No CSV import or directory sync.
- Auth: Google only for the MVP.
