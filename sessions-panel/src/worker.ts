// The plugin's worker: the only side that may call workspace.list, project.list and workspace.open.
// Snoozes live in plugin storage under `snoozes`, keyed by workspace id.
import type { OrcaWorkerApi } from 'orca/worker'
import { findIcon, primePrCache, prCacheSnapshot, repoDefaultBranches, repoGroups, repoPrs } from './decor'
import { openPluginPanel, openPortlessPanel, workspacePorts } from './ports'
import { attention, shelve } from './shelve'
import { workspacesGit } from './gitstate'
import { workspacesJira } from './jira'
import { orcaStatuses, setStage, workspacesStages } from './stage'
import type { ProjectDecor, PrsAnswer, SentBack, Snoozes, StageChange, StagesAnswer, Task, TaskKind, TasksAnswer } from './protocol'

export const SNOOZES = 'snoozes'

async function readSnoozes(orca: OrcaWorkerApi): Promise<Snoozes> {
  const value = await orca.storage.get(SNOOZES)
  const out: Snoozes = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, at] of Object.entries(value)) if (typeof at === 'number') out[id] = at
  }
  return out
}

/** Drops snoozes that have woken, and (when the list is complete) those of removed workspaces. */
export function pruneSnoozes(snoozes: Snoozes, now: number, existing: ReadonlySet<string> | null): Snoozes {
  const out: Snoozes = {}
  for (const [id, at] of Object.entries(snoozes)) {
    if (at <= now) continue
    if (existing && !existing.has(id)) continue
    out[id] = at
  }
  return out
}

const sameKeys = (a: Snoozes, b: Snoozes) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => b[k] === a[k])

const normPath = (p: string) => p.replace(/[\\/]+$/, '')

/** A repo's main checkout: the worktree that lives in the project's own folder. */
export function isMainCheckout(
  ws: { kind: string; path: string; projectId?: string | null },
  roots: ReadonlyMap<string, string>
): boolean {
  if (ws.kind !== 'worktree' || !ws.projectId) return false
  const root = roots.get(ws.projectId)
  return root !== undefined && root === normPath(ws.path)
}

/** A main checkout or a folder project's folder is a main thread; a folder with no project is a bot. */
export function taskKind(ws: { kind: string; path: string; projectId?: string | null }, roots: ReadonlyMap<string, string>): TaskKind {
  if (ws.kind === 'folder') return ws.projectId ? 'main' : 'bot'
  return isMainCheckout(ws, roots) ? 'main' : 'worktree'
}

export const SENT_BACK = 'sentBack'
export const STAGE_PICKED = 'stagePicked'

async function stagesAnswer(orca: OrcaWorkerApi): Promise<StagesAnswer> {
  const [stages, picked, statuses] = await Promise.all([workspacesStages(), readTimes(orca, STAGE_PICKED), orcaStatuses()])
  return { stages, picked, statuses }
}

export async function changeStage(orca: OrcaWorkerApi, workspaceId: string, change: StageChange): Promise<StagesAnswer> {
  await setStage(workspaceId, change)
  if (change.status !== undefined) {
    await orca.storage.set(STAGE_PICKED, { ...(await readTimes(orca, STAGE_PICKED)), [workspaceId]: Date.now() })
  }
  return stagesAnswer(orca)
}

async function readTimes(orca: OrcaWorkerApi, key: string): Promise<Record<string, number>> {
  const value = await orca.storage.get(key)
  const out: Record<string, number> = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, at] of Object.entries(value)) if (typeof at === 'number') out[id] = at
  }
  return out
}

export async function sendBack(orca: OrcaWorkerApi, workspaceId: string): Promise<SentBack> {
  requireId(workspaceId)
  const all = { ...(await readTimes(orca, SENT_BACK)), [workspaceId]: Date.now() }
  await orca.storage.set(SENT_BACK, all)
  return all
}

/** Each task's unread flag at the last list, to notice a new unread reply. */
let lastUnread = new Map<string, boolean>()

/**
 * Ends a send-back (or bot dismissal) once the thread has new activity. Orca's lastActivityAt does
 * not move for work done in a chat window, so the signs are its state: an agent working there,
 * one waiting for you, or an unread reply it did not have at the last list.
 */
export const DEV_COMMAND = 'sh "$HOME/.local/bin/dev.sh"'

export async function startDev(orca: OrcaWorkerApi, workspaceId: string): Promise<{ terminalId: string; focused: boolean }> {
  await orca.host.call('workspace.open', { workspaceId })
  const { terminalId } = await orca.host.call('terminal.create', { workspaceId, title: 'dev', command: DEV_COMMAND })
  const { focused } = await orca.host.call('terminal.focus', { terminalId })
  return { terminalId, focused }
}

export function endSentBack(sentBack: SentBack, tasks: readonly Task[], prevUnread: ReadonlyMap<string, boolean>): SentBack {
  const out: SentBack = {}
  const byId = new Map(tasks.map((t) => [t.id, t]))
  for (const [id, at] of Object.entries(sentBack)) {
    const t = byId.get(id)
    const newReply = !!t?.unread && prevUnread.get(id) === false
    if (t && (t.state === 'working' || t.state === 'permission' || newReply)) continue
    out[id] = at
  }
  return out
}

export async function listTasks(orca: OrcaWorkerApi): Promise<TasksAnswer> {
  const [{ workspaces, truncated }, { projects }, context] = await Promise.all([
    orca.host.call('workspace.list', { includeStatus: true }),
    orca.host.call('project.list', {}),
    orca.host.call('workspace.readContext', {}).catch(() => null)
  ])
  const hidden = new Set(projects.filter((p) => p.hidden).map((p) => p.id))
  const names = new Map(projects.map((p) => [p.id, p.name]))
  const roots = new Map(projects.map((p) => [p.id, normPath(p.path)]))

  const tasks: Task[] = []
  const paths = new Map<string, string>()
  for (const ws of workspaces) {
    if (ws.projectId && hidden.has(ws.projectId)) continue
    // Only this machine's folders can hold a local dev server.
    if (!ws.hostId || ws.hostId === 'local') paths.set(ws.id, ws.path)
    tasks.push({
      id: ws.id,
      kind: taskKind(ws, roots),
      name: ws.name,
      project: ws.project ?? (ws.projectId ? (names.get(ws.projectId) ?? null) : null),
      projectId: ws.projectId ?? null,
      branch: ws.branch,
      state: ws.status?.state ?? null,
      unread: ws.status?.unread ?? false,
      lastActivityAt: ws.status?.lastActivityAt ?? null
    })
  }

  lastKinds = tasks.map((t) => ({ id: t.id, kind: t.kind }))
  lastIndex = {
    paths: tasks.map((t) => ({ id: t.id, path: paths.get(t.id) ?? '' })).filter((t) => t.path),
    tasks: tasks.map((t) => ({ id: t.id, kind: t.kind, projectId: t.projectId, branch: t.kind === 'bot' ? null : t.branch })),
    roots: new Map(projects.filter((p) => !p.hostId || p.hostId === 'local').map((p) => [p.id, p.path]))
  }

  const now = Date.now()
  const stored = await readSnoozes(orca)
  // A truncated list may miss live workspaces, so only drop removed ones from a full list.
  const snoozes = pruneSnoozes(stored, now, truncated ? null : new Set(workspaces.map((w) => w.id)))
  if (!sameKeys(stored, snoozes)) await orca.storage.set(SNOOZES, snoozes)
  const storedBack = await readTimes(orca, SENT_BACK)
  const kept = truncated ? storedBack : pruneSnoozes(storedBack, -Infinity, new Set(workspaces.map((w) => w.id)))
  const sentBackNow = endSentBack(kept, tasks, lastUnread)
  lastUnread = new Map(tasks.map((t) => [t.id, t.unread]))
  if (!sameKeys(storedBack, sentBackNow)) await orca.storage.set(SENT_BACK, sentBackNow)

  return { tasks, snoozes, sentBack: sentBackNow, currentId: context?.workspaceId ?? null, truncated, fetchedAt: now }
}

/** What the last list held, so icons and PRs need no second workspace.list. */
/** Each listed task's kind, for picking which ones have git state. */
let lastKinds: { id: string; kind: string }[] = []

let lastIndex: {
  tasks: { id: string; kind: TaskKind; projectId: string | null; branch: string | null }[]
  roots: Map<string, string>
  /** Local workspace folders, for matching portless routes. */
  paths: { id: string; path: string }[]
} | null = null

async function index(orca: OrcaWorkerApi) {
  if (!lastIndex) await listTasks(orca)
  return lastIndex!
}

const iconCache = new Map<string, string | null>()

/** Icons (local projects only: read from disk) and sidebar groups for the projects that have tasks. */
export async function projectDecor(orca: OrcaWorkerApi): Promise<ProjectDecor> {
  const { tasks, roots } = await index(orca)
  const ids = [...new Set(tasks.map((t) => t.projectId).filter((p): p is string => !!p))]
  const icons: ProjectDecor['icons'] = {}
  for (const id of ids) {
    const root = roots.get(id)
    if (!root) continue
    if (!iconCache.has(root)) iconCache.set(root, await findIcon(root).catch(() => null))
    icons[id] = iconCache.get(root) ?? null
  }
  const groups: ProjectDecor['groups'] = {}
  const known = await repoGroups().catch(() => new Map<string, string | null>())
  for (const id of ids) if (known.has(id)) groups[id] = known.get(id) ?? null
  return { icons, groups }
}

const PR_CACHE = 'prCache'
let prCachePrimed = false

/** Each task's PR, matched by branch in its project's repo; `stale` projects are read again. */
export async function taskPrs(orca: OrcaWorkerApi, force = false, stale: readonly string[] = []): Promise<PrsAnswer> {
  if (!prCachePrimed) {
    // The worker stops when idle; the stored cache keeps a 30-minute cache from being thrown away.
    primePrCache(await orca.storage.get(PR_CACHE).catch(() => null))
    prCachePrimed = true
  }
  const before = JSON.stringify(prCacheSnapshot())
  const { tasks, roots } = await index(orca)
  const byProject = new Map<string, typeof tasks>()
  for (const t of tasks) {
    if (!t.projectId || !t.branch || !roots.has(t.projectId)) continue
    byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t])
  }
  const prs: PrsAnswer['prs'] = {}
  let error: string | null = null
  await Promise.all(
    [...byProject].map(async ([projectId, list]) => {
      try {
        const root = roots.get(projectId)!
        const [map, defaults] = await Promise.all([repoPrs(root, force || stale.includes(projectId)), repoDefaultBranches(root)])
        for (const t of list) {
          if (t.kind === 'main' && defaults.has(t.branch!)) continue
          const pr = map.get(t.branch!)
          if (pr) prs[t.id] = pr
        }
      } catch (e) {
        error ??= (e as Error).message || String(e)
      }
    })
  )
  const after = prCacheSnapshot()
  if (JSON.stringify(after) !== before) await orca.storage.set(PR_CACHE, after as never).catch(() => {})
  return { prs, error }
}

function requireId(id: unknown, what = 'workspaceId'): string {
  if (typeof id !== 'string' || !id) throw new Error(`Missing ${what}.`)
  return id
}

export async function setSnooze(orca: OrcaWorkerApi, workspaceId: string, until: number): Promise<Snoozes> {
  requireId(workspaceId)
  if (typeof until !== 'number' || !Number.isFinite(until) || until <= Date.now()) {
    throw new Error('The wake time must be in the future.')
  }
  const snoozes = { ...(await readSnoozes(orca)), [workspaceId]: until }
  await orca.storage.set(SNOOZES, snoozes)
  return snoozes
}

export async function clearSnooze(orca: OrcaWorkerApi, workspaceId: string): Promise<Snoozes> {
  requireId(workspaceId)
  const snoozes = await readSnoozes(orca)
  delete snoozes[workspaceId]
  await orca.storage.set(SNOOZES, snoozes)
  return snoozes
}


// ---- Status bar: how many tasks need attention; pressing it opens the panel ----------------

export const STATUS_ITEM = 'tasks-status'
const STATUS_POLL_MS = 60_000
const STATUS_DEBOUNCE_MS = 1_500

/** The status bar item for the current list: count, tone and which tasks, for the tooltip. */
export function statusFor(answer: TasksAnswer, now: number) {
  const wanting = shelve(answer.tasks, answer.snoozes, {}, now, answer.sentBack).active.filter((t) => attention(t))
  const needs = wanting.filter((t) => attention(t) === 'needs').length
  const names = wanting.map((t) => (t.kind === 'main' ? (t.project ?? t.name) : t.name))
  if (!wanting.length) return { text: 'Tasks', tone: 'neutral' as const, tooltip: 'Nothing needs attention. Open Tasks (⌘⇧T)' }
  const list = names.slice(0, 5).join(', ') + (names.length > 5 ? `, and ${names.length - 5} more` : '')
  return {
    text: `${wanting.length}`,
    tone: needs ? ('warning' as const) : ('success' as const),
    tooltip: `${wanting.length} need${wanting.length === 1 ? 's' : ''} attention: ${list}. Open Tasks (⌘⇧T)`
  }
}

function startStatusBar(orca: OrcaWorkerApi): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let last = ''
  const update = async () => {
    try {
      const next = statusFor(await listTasks(orca), Date.now())
      const key = JSON.stringify(next)
      if (key === last) return
      last = key
      await orca.host.call('statusBar.update', { id: STATUS_ITEM, ...next })
    } catch (e) {
      orca.log(`status bar: ${(e as Error).message || String(e)}`)
    }
  }
  const soon = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void update(), STATUS_DEBOUNCE_MS)
    unref(timer)
  }
  const subs = (['workspace.created', 'workspace.removed', 'workspace.changed', 'agent.status.changed'] as const).map((e) =>
    orca.events.on(e, soon)
  )
  // Snoozes waking and threads leaving "touched today" change the count without an event.
  const poll = setInterval(() => void update(), STATUS_POLL_MS)
  unref(poll)
  void update()
  return () => {
    if (timer) clearTimeout(timer)
    clearInterval(poll)
    for (const s of subs) s.dispose()
  }
}

/** Timers never keep the worker's process (or a test run) alive on their own. */
function unref(timer: unknown): void {
  ;(timer as { unref?: () => void } | null)?.unref?.()
}

let stopStatusBar: (() => void) | null = null

export function deactivate(): void {
  stopStatusBar?.()
  stopStatusBar = null
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.commands.register('tasks.open', async () => {
    await openPluginPanel('sessions-panel', 'Tasks')
    return 'Opened Tasks'
  })
  stopStatusBar = startStatusBar(orca)
  orca.panels.handle('tasks.list', () => listTasks(orca))
  orca.panels.handle('task.open', async ({ workspaceId }) => {
    await orca.host.call('workspace.open', { workspaceId: requireId(workspaceId) })
    return { opened: true }
  })
  orca.panels.handle('projects.decor', () => projectDecor(orca))
  orca.panels.handle('tasks.prs', (input) => taskPrs(orca, !!input?.force, input?.stale ?? []))
  orca.panels.handle('snooze.set', ({ workspaceId, until }) => setSnooze(orca, workspaceId, until))
  orca.panels.handle('tasks.git', async (input) => {
    const { paths } = await index(orca)
    // Bots are plain folders; git state is for worktrees and main threads.
    const gitIds = new Set(lastKinds.filter((t) => t.kind !== 'bot').map((t) => t.id))
    return workspacesGit(paths.filter((p) => gitIds.has(p.id)), new Set(input?.stale ?? []))
  })
  orca.panels.handle('tasks.jira', async (input) => {
    await index(orca)
    // Only worktrees carry Orca's ticket links.
    const ids = lastKinds.filter((t) => t.kind === 'worktree').map((t) => t.id)
    return workspacesJira(ids, new Set(input?.stale ?? []))
  })
  orca.panels.handle('tasks.ports', async () => workspacePorts((await index(orca)).paths))
  orca.panels.handle('task.showPorts', async ({ workspaceId }) => {
    // The portless panel lists the focused workspace's routes, so show this workspace first.
    await orca.host.call('workspace.open', { workspaceId: requireId(workspaceId) })
    await openPortlessPanel()
    return { opened: true }
  })
  orca.panels.handle('task.startDev', ({ workspaceId }) => startDev(orca, requireId(workspaceId)))
  orca.panels.handle('tasks.stages', () => stagesAnswer(orca))
  orca.panels.handle('task.setStage', ({ workspaceId, status, comment }) => changeStage(orca, requireId(workspaceId), { status, comment }))
  orca.panels.handle('thread.sendBack', ({ workspaceId }) => sendBack(orca, workspaceId))
  orca.panels.handle('snooze.clear', ({ workspaceId }) => clearSnooze(orca, workspaceId))
}
