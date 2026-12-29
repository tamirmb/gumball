# Deploying to a VPS

One server runs four containers: Caddy (HTTPS), the app, a one-time restore, and Litestream (backups). A server with 1 GB of memory is enough to run it, and 2 GB if it also builds the image.

## Before you start

- **Server:** a current Debian or Ubuntu with [Docker](https://docs.docker.com/engine/install/), key-only SSH, automatic security updates, and a firewall that allows only SSH, 80 and 443. Docker's own ports bypass `ufw`, which is fine here because only 80 and 443 are published.
- **Domain:** an A record (and AAAA, if the server has IPv6) pointing to the server.
- **Google sign-in:** an OAuth client, as described in the main README, with the redirect URI `https://<your domain>/api/auth/callback/google`.
- **Backups:** a private S3-compatible bucket, for example Cloudflare R2, and an access key that can read and write only that bucket.

## First start

On the server, with this repository in `/opt/gumball`:

```
cd /opt/gumball/deploy
cp .env.example .env && chmod 600 .env     # then fill it in
docker compose build                       # or set IMAGE in .env and run: docker compose pull
docker compose up -d --wait
```

Open the site, sign in, and create the first group. The setup commands on the site always link to `https://gumball.sh`. On any other domain, tell people to run `npx gumballs setup --server https://<your domain>` instead.

If the app does not start, `docker compose logs restore app caddy` usually says why. A wrong bucket or key stops it on purpose, so it never runs without backups.

## Updating

```
git pull && docker compose build           # or: docker compose pull
docker compose up -d --wait
```

The site is away for a few seconds. When the database has to change shape, a copy is saved next to it first and removed after 30 days. To go back to an older version, check it out (or set `IMAGE` to its tag) and run the last command again.

## Backups

Changes reach the bucket within seconds, and any moment of the last 30 days can be restored. **Test this before launch and every few months.** This restores into a temporary file, checks it, and leaves the live database alone:

```
docker compose run --rm restore restore -integrity-check full -o /tmp/check.db /data/gumball.db
```

- **New server:** do the first start again with the same `.env`. An empty server restores the latest backup by itself.
- **Go back in time**, for example after deleting something by mistake. Everything after that moment is lost:

  ```
  docker compose stop app backup
  docker compose run --rm restore restore -timestamp 2027-01-15T09:00:00Z -o /data/restored.db /data/gumball.db
  docker compose run --rm prepare sh -c 'cd /data && mkdir -p replaced && mv gumball.db* .gumball.db* replaced/; mv restored.db gumball.db'
  docker compose up -d --wait
  ```

  Delete `/data/replaced` once everything looks right.

Keep a copy of `.env` somewhere safe, such as a password manager. It is not in the backups.

## Watching it

Nothing warns you by itself yet. Set up an external monitor (many are free) for `https://<your domain>/healthz`, and turn on your VPS provider's disk alert. `docker compose logs --since 24h backup` shows backup problems.
