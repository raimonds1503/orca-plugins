# Portless URLs

A right-sidebar HTML panel (`src/panel.ts`, drawn by `src/view.ts` with `src/styles.ts`) and the plugin's own worker (`src/worker.ts`). The styles are the Tasks panel's (`sessions-panel/src/styles.ts`), so the two look alike side by side. The panel asks with `plugin.request`, the worker answers with `orca.panels.handle`; `src/protocol.ts` types both sides. Orca transpiles both files when they load, so there is no build step: save and the panel or worker reloads. `orca plugin test .` runs `src/view.test.ts`, `src/match.test.ts` and `src/worker.test.ts` in Node with `orca/testing`; `npx tsc -p .` type-checks against the typings `orca plugin types .` writes to `.orca/types/`. With the folder loaded, `orca plugin dev request . routes.get --data '{}'` calls the worker as the panel does.

## Develop

```sh
orca plugin validate .
orca plugin dev watch .    # loads this folder into Orca and prints its logs and reloads; Ctrl-C unloads it
```

Orca names the publisher after where the plugin is installed from: the GitHub or GitLab owner of
its repository, or `local` for a folder. See
https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md.

`Mod+Shift+P` (command "Portless URLs: Open panel") opens the panel through Orca's CLI, since the plugin API cannot open a panel itself. A globe item in the status bar shows the focused workspace's route count, green when anything runs and "Portless" when nothing does; hovering lists the routes and pressing it opens the panel. The worker updates it on `workspace.changed` and every 15 s, since dev servers start and stop without an Orca event.
