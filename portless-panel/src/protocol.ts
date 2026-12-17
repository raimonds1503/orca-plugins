// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Lists portless routes, split into the focused workspace's and every route grouped by owner. */
    'routes.get': { input: { workspaceId?: string | null }; output: RoutesAnswer }
    /** Opens a "dev" terminal in the workspace running ~/.local/bin/dev.sh, then focuses it. Only on a press. */
    'dev.start': { input: { workspaceId: string }; output: DevStartAnswer }
  }
}

export type DevStartAnswer = {
  terminalId: string
  /** False when Orca did not move to the terminal (a newer focus request won). */
  focused: boolean
}

export type Route = {
  hostname: string
  url: string
  port: number
  /** Null for a portless alias with no process behind it. */
  pid: number | null
  registeredAt: number | null
  /** Working directory of `pid`, or null when unknown. */
  cwd: string | null
}

export type RouteGroup = {
  /** Stable key for the group: the workspace id, the cwd, or `none`. */
  key: string
  /** Workspace name, a home-shortened cwd, or "No process". */
  label: string
  /** Home-shortened cwd or workspace path, when there is one. */
  detail: string | null
  routes: Route[]
}

export type RoutesAnswer = {
  /** `missing`: portless was not found. `failed`: it ran but failed or printed something unreadable. */
  error: { kind: 'missing' | 'failed'; message: string } | null
  workspace: { id: string; name: string; path: string } | null
  /** Routes whose process runs in the focused workspace's folder, sorted by hostname. */
  routes: Route[]
  /** Every route, grouped by the workspace (or folder) its process runs in. */
  groups: RouteGroup[]
  /** Where portless was found, for the footer. */
  binary: string | null
  fetchedAt: number
}
