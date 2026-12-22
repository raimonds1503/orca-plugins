# Tasks (Orca plugin)

A right-sidebar panel listing every worktree across all your Orca projects, T3 Code style.
Folder workspaces, each repo's main checkout, and projects hidden in Orca are left out.

- **Active**: not working, not snoozed, newest activity first. Status dot plus pills:
  "Needs you" (permission/waiting/blocked), "Done" (unread). Click a row to open it in Orca.
- **Working**: agents that are working, in a compact collapsible shelf. A task stays here about
  10 s after its agent stops, then returns to Active.
- **Snoozed**: collapsed by default, with each row's wake time. Snooze from a row's `⋯` menu:
  1 hour, 3 hours, Tomorrow 09:00, Next Monday 09:00, Next Wednesday 09:00, Forever (for branches like `staging`), or a
  custom date/time; Unsnooze from the same menu. Snoozes live in plugin storage (`snoozes`, keyed by workspace id). Removed
  workspaces and woken snoozes are dropped on the next list.
- **Status and note**: each worktree's Orca board status (the statuses, colours and icons set up on
  Orca's Workspace board, read from Orca's settings) shows as a pill under the row; the default status
  has none. Press the pill, or use the `⋯` menu, to change it. While a task is on the default status, a
  dashed pill suggests one from its PR (open: In review, merged: Done). The note is the worktree's Orca
  comment, edited in the `⋯` menu and cleared with its ×. Both are written with `orca worktree set`.
- **Start dev server**: the first item in the `⋯` menu (not on bots). It opens the workspace and runs
  `~/.local/bin/dev.sh` in a new terminal named "dev", as the Portless URLs panel's Start button does.

Each row shows the project's icon with the agent status dot on its corner, the project name in its
own colour, and the branch's GitHub PR: `#873` coloured by state (green open, grey draft, purple
merged, red closed), with CI checks and review. Click the PR badge to open it on GitHub.

- **Project icons** are read from each local repo: an app icon (`apple-touch-icon.png`,
  `icon-192.png`, Next.js `app/icon.*`) in the repo or any `apps/*`, else a favicon; the stock
  create-next-app favicon is skipped. Without one, a coloured letter tile. Orca's plugin API has
  no project icon, so these may differ from Orca's sidebar.
- **Colours** follow Orca's sidebar project groups: every project in a group shares one colour,
  ungrouped projects are grey. The plugin API has no groups, so the worker reads them from
  Orca's CLI (`orca repo list --json`, cached 5 minutes). Without the CLI, each project gets
  its own colour.
- **PRs** come from the GitHub CLI (`gh pr list` per repo, matched by branch, cached 2 minutes;
  the refresh button forces a fresh read). Needs `gh` installed and logged in; otherwise a note
  says why. Orca's plugin API has no PR data.

## Shortcut and status bar

- **⌘⇧T** (Ctrl+Shift+T elsewhere), or **Tasks: Open panel** in the command palette, opens the panel.
- A **status bar item** shows how many tasks need attention (amber when one needs you, green when
  only finished work waits, "Tasks" when nothing does); hover lists them, press opens the panel.
  The worker keeps it current from workspace and agent events, and once a minute.
- The plugin API cannot open a panel itself, so both go through Orca's CLI (`orca plugin open`).

## Layout

- `src/worker.ts`: the only code that calls Orca (`workspace.list`, `project.list`,
  `workspace.readContext`, `workspace.open`, storage).
- `src/decor.ts`: project icons from disk and PRs through `gh` (worker side).
- `src/panel.ts`: the HTML panel: state, events, timers, the snooze popover.
- `src/view.ts`: pure HTML rendering; `src/styles.ts`: CSS on Orca's `--orca-*` theme variables.
- `src/shelve.ts`, `src/time.ts`: shelf sorting, linger, snooze presets and parsing.

## Develop

```sh
orca plugin dev load . --approve <fingerprint>   # first time; prints the fingerprint to approve
orca plugin dev reload .                          # after edits (dev load does not watch)
orca plugin open local.sessions-panel --panel tasks
npx tsc -p . && orca plugin test . && orca plugin check .
```
