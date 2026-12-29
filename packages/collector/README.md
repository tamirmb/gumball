# gumballs

Uploads your Claude Code token counts to [Gumball](https://gumball.sh), so you can see your usage and compare it with others.

```
npx gumballs setup
```

or `bunx gumballs setup`. Needs Node.js 22.13 or later.

This opens your browser to approve the login, uploads the usage still on your computer, and adds a hook to your Claude Code settings that keeps it up to date. You can run it again at any time.

## What is sent

Totals per hour, session, model and app: token counts, and the number of responses, web searches and web fetches. Also the name of your computer, which you can choose with `--name`. Never prompts, answers, code, file names or paths.

To see exactly what would be sent, without sending anything:

```
npx gumballs sync --dry-run --json
```

## Commands

| Command | What it does |
|---|---|
| `setup` | Links this machine, uploads your usage and keeps it up to date |
| `status` | Shows the linked account, the last sync and what is waiting |
| `sync` | Uploads new usage now |
| `install-schedule` | Syncs every hour, for machines where hooks are blocked (macOS and Linux) |
| `uninstall-hook`, `uninstall-schedule` | Turn automatic sync off |
| `logout` | Unlinks this machine |

`npx gumballs --help` lists every command and option. With `npm install -g gumballs`, the command is `gumball`.

## Updating

```
npx gumballs@latest setup
```

Automatic sync runs a copy of this program in `~/.config/gumball` (on Windows, `%APPDATA%\gumball`). The copy never updates itself.

## Removing

```
npx gumballs uninstall-hook
npx gumballs uninstall-schedule
npx gumballs logout
```

Then restart Claude Code and delete `~/.config/gumball`.
