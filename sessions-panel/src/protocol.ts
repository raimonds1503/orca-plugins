// The panel <-> worker contract, declared once: src/panel.ts and src/worker.ts both read it.
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Every workspace in every visible project (worktrees, main threads, bots), with snoozes. */
    'tasks.list': { output: TasksAnswer }
    /** Shows a workspace in Orca, as clicking it in the sidebar does. */
    'task.open': { input: { workspaceId: string }; output: { opened: boolean } }
    /** Per project: its icon (an app icon or favicon from its repo) and its sidebar group id. */
    'projects.decor': { output: ProjectDecor }
    /**
     * The GitHub PR for each task's branch, through `gh`, cached 30 minutes (2 while checks run).
     * `force` reads every repo again; `stale` names projects whose agent just finished.
     */
    'tasks.prs': { input: { force?: boolean; stale?: string[] }; output: PrsAnswer }
    /** Portless dev URLs per task id (tasks without any are left out). */
    'tasks.ports': { output: Record<string, TaskPorts> }
    /** Local git state per task id (worktrees and main threads); `stale` ids are read again. */
    'tasks.git': { input: { stale?: string[] }; output: Record<string, GitState> }
    /** The Jira ticket Orca has linked to each task, with its status; `stale` ids re-read status. */
    'tasks.jira': { input: { stale?: string[] }; output: Record<string, JiraInfo> }
    /** Opens the workspace in Orca and shows the Portless URLs plugin's panel for it. */
    'task.showPorts': { input: { workspaceId: string }; output: { opened: boolean } }
    /** Opens the workspace and runs ~/.local/bin/dev.sh in a new "dev" terminal, then focuses it. */
    'task.startDev': { input: { workspaceId: string }; output: { terminalId: string; focused: boolean } }
    'tasks.stages': { output: StagesAnswer }
    'task.setStage': { input: { workspaceId: string } & StageChange; output: StagesAnswer }
    /** Snoozes a workspace until `until` (ms since epoch); answers every snooze. */
    'snooze.set': { input: { workspaceId: string; until: number }; output: Snoozes }
    /** Wakes a workspace now; answers every snooze. */
    'snooze.clear': { input: { workspaceId: string }; output: Snoozes }
    /** Sends a main thread back to its section (or hides a bot) until new activity; answers all. */
    'thread.sendBack': { input: { workspaceId: string }; output: SentBack }
  }
}

/** Workspace id -> when a main thread was sent back (or a bot dismissed), ms since epoch. */
export type SentBack = Record<string, number>

export type TaskStage = { status: string; comment: string }
export type StageChange = { status?: string; comment?: string }
export type StageDef = { id: string; label: string; color: string; icon: string }
export const DEFAULT_STATUSES: StageDef[] = [
  { id: 'todo', label: 'Todo', color: 'neutral', icon: 'circle' },
  { id: 'in-progress', label: 'In progress', color: 'conductor-progress', icon: 'conductor-progress' },
  { id: 'in-review', label: 'In review', color: 'conductor-review', icon: 'conductor-review' },
  { id: 'completed', label: 'Done', color: 'conductor-done', icon: 'conductor-done' }
]
export type StagesAnswer = { stages: Record<string, TaskStage>; picked: Record<string, number>; statuses: StageDef[] }

/** Workspace id -> wake time (ms since epoch); `FOREVER` never wakes. */
export type Snoozes = Record<string, number>

/** "Snooze forever": the largest time a Date can hold, so it never wakes and still sorts last. */
export const FOREVER = 8_640_000_000_000_000

export type ProjectDecor = {
  /** Project id -> icon data URL, or null when it has none. */
  icons: Record<string, string | null>
  /** Project id -> Orca sidebar group id, or null when ungrouped. Missing when Orca's CLI is not found. */
  groups: Record<string, string | null>
}

/** `src` is a data URL; `bleed` (opaque corners, measured in the panel) fills the tile, else inset. */
export type ProjectIcon = { src: string; bleed: boolean }

/**
 * A workspace's local git state. `unpushed`: commits ahead of its upstream, or (never pushed)
 * commits no remote has. `behind`: commits its upstream has, as of the last fetch.
 */
export type GitState = { dirty: number; unpushed: number; behind: number; upstream: boolean }

/** A ticket's status: its name in Jira, and which of To Do / In Progress / Done it counts as. */
export type JiraStatus = { name: string; category: 'todo' | 'progress' | 'done' }
/** A Jira ticket linked to a workspace in Orca. `status` is null when Jira could not be read. */
export type JiraInfo = { key: string; title: string; url: string; status: JiraStatus | null }

/** One portless dev URL. */
export type PortRoute = { hostname: string; url: string; port: number }
/** A workspace's portless routes, sorted by hostname. */
export type TaskPorts = { count: number; routes: PortRoute[] }

export type PrState = 'open' | 'draft' | 'merged' | 'closed'
export type PrChecks = 'passing' | 'failing' | 'pending' | null
export type PrReview = 'approved' | 'changes' | null
export type PrInfo = { number: number; title: string; url: string; state: PrState; checks: PrChecks; review: PrReview }

export type PrsAnswer = {
  /** Task id -> its PR; tasks without one are left out. */
  prs: Record<string, PrInfo>
  /** Why some or all PRs are missing (gh not installed, not logged in), or null. */
  error: string | null
}

export type AgentState = 'working' | 'permission' | 'done' | 'active' | 'inactive'

/**
 * `worktree`: a feature worktree. `main`: a repo's main checkout (or a folder project's own folder).
 * `bot`: a folder workspace with no project, as Orca's Bots are.
 */
export type TaskKind = 'worktree' | 'main' | 'bot'

/** One workspace row. */
export type Task = {
  id: string
  kind: TaskKind
  name: string
  project: string | null
  projectId: string | null
  branch: string | null
  state: AgentState | null
  unread: boolean
  lastActivityAt: number | null
}

export type TasksAnswer = {
  tasks: Task[]
  snoozes: Snoozes
  sentBack: SentBack
  /** The workspace Orca shows now, from workspace.readContext (an HTML panel gets no initial event). */
  currentId: string | null
  /** Orca cut the workspace list short. */
  truncated: boolean
  fetchedAt: number
}
