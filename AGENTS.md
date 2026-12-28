# Working on tokencount

See `SPEC.md` for the product, `ARCHITECTURE.md` for the design and `README.md` for running it locally.

## 1. Start in a worktree

Several people and agents may work here at once, so never develop in the main checkout. Give each feature its own worktree and branch, starting from `main`:

```
git worktree add .claude/worktrees/<name> -b <type>/<name> main
cd .claude/worktrees/<name>
pnpm install
```

- Name the branch after the change, with a commit type from below: `feat/group-addresses`, `fix/upload-retry`.
- Run `git worktree list` first. Leave other worktrees and their branches alone.
- To run `pnpm dev` next to another copy, choose free ports: `API_PORT=3001 WEB_PORT=5174 pnpm dev`.
- `pnpm e2e` always uses port 3100, so only one worktree can run it at a time.
- Each worktree has its own local database. `apps/server/.env.development` is not in git, so copy it over if you need Google sign-in.

## 2. Commit with semantic messages

Commit often, in small steps:

```
<type>: <summary>

- <detail, if needed>
```

- Types: `feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`.
- Write everything in lowercase, and the summary in the imperative: `feat: let owners change a group's address`.

## 3. Squash merge to main

When the change is complete, in the worktree:

1. Commit everything, then bring in the latest `main` with `git merge main` and resolve any conflicts. If both sides added a database migration, remove yours and generate it again with `pnpm --filter @tokencount/server db:generate`.
2. Run `pnpm typecheck`, `pnpm test` and `pnpm e2e`. All must pass.

Then, in the main checkout, which must be on `main` with nothing staged:

```
git merge --squash <type>/<name>
git commit
git worktree remove .claude/worktrees/<name>
```

- Each feature becomes one commit on `main`. Its message follows the format above and describes the whole change, not the steps taken.
- The main checkout may hold someone's uncommitted work. Do not stash, discard or commit it. If it blocks the merge, stop and ask.
