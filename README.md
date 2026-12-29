# Gumball

Group leaderboards for Claude Code usage. See `SPEC.md` for the product and `ARCHITECTURE.md` for the design.

## Try it locally

Needs Node 22.13 or later and pnpm. No Google credentials required.

```
pnpm install
pnpm dev                                                # then open http://localhost:5173
pnpm gumball setup --server http://localhost:5173       # in a second terminal
```

Locally, use `pnpm gumball` wherever the site says `npx gumballs`.

`setup` links this machine, uploads your usage and turns on automatic sync. To do these one at a time, use `login`, `sync` and `install-hook`.

`install-hook` adds a `Stop` and a `SessionEnd` hook to your Claude Code settings and leaves everything else in that file alone. The hook runs a copy of the collector in `~/.config/gumball`, so after changing the collector run `pnpm gumball install-hook` again. `pnpm gumball uninstall-hook` removes the hook. `pnpm gumball status` shows when it last ran. Where Claude Code hooks are blocked, `install-schedule` syncs every hour instead (macOS and Linux).

The sign-in page offers four local test users, so you can try permissions from different sides (use a private window for the second one). The local database is `apps/server/data/dev.db`.

## Checks

```
pnpm test        # unit and API tests
pnpm typecheck
pnpm e2e         # browser test, needs Google Chrome
```

## Deployment

See `deploy/README.md`.

## Google sign-in

1. In Google Cloud, create an OAuth client of type "Web application".
2. Set the consent screen to "External" and publish it, so that any Google account can sign in. It needs the home page, `/privacy` and `/terms`. For a private deployment, choose "Internal" instead to limit it to your Workspace.
3. Add these redirect URIs:
   - `http://localhost:5173/api/auth/callback/google` for local use
   - `https://<your domain>/api/auth/callback/google` for production
4. For local use, put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_HOSTED_DOMAIN` in `apps/server/.env.development`. Never commit this file.

Production settings are listed in `deploy/.env.example`.

## License

MIT, see `LICENSE`. The provider logos in `apps/web/src/providers.ts` belong to their owners.
