// Tasks panel (HTML). Holds the state, asks the worker for the list, redraws on workspace and agent
// events, and keeps one timer for the next wake or the end of a Working linger.
import { DEFAULT_STATUSES, type StageChange, type TasksAnswer } from './protocol'
import { shelve, trackWorking } from './shelve'
import { css } from './styles'
import { parseWakeTime } from './time'
import { menuHtml, portsMenuHtml, sendBackLabel, renderPanel, stageMenuHtml, type ViewState } from './view'

const UI_KEY = 'ui'
const REFRESH_DEBOUNCE_MS = 250
/** A safety refresh in case an event was missed, and to keep "4m ago" current. */
const POLL_MS = 60_000
/** setTimeout's ceiling is ~24.8 days; wake timers re-arm in steps of at most an hour. */
const MAX_TIMER_MS = 60 * 60 * 1000

const state: ViewState = {
  answer: null,
  error: null,
  loading: false,
  snoozes: {},
  tracker: {},
  sentBack: {},
  workingOpen: true,
  snoozedOpen: false,
  mainsOpen: false,
  currentId: null,
  menuFor: null,
  icons: {},
  groups: {},
  prs: {},
  ports: {},
  git: {},
  jira: {},
  prError: null,
  stages: {},
  stagePicked: {},
  statuses: DEFAULT_STATUSES
}
let customError: string | null = null
/** Which popover is open for `state.menuFor`: the snooze menu (⋯) or the portless URLs (globe). */
let menuKind: 'snooze' | 'ports' | 'stage' = 'snooze'

const style = document.createElement('style')
style.textContent = css
document.head.appendChild(style)
const root = document.createElement('main')
document.body.appendChild(root)
const menu = document.createElement('div')
menu.className = 'menu'
menu.setAttribute('role', 'menu')
menu.hidden = true
document.body.appendChild(menu)

const errorText = (e: unknown) => (e as Error)?.message || String(e)

// ---- Drawing --------------------------------------------------------------------------------

let lastHtml = ''

/**
 * Replaces the markup only when it changed: agents post status several times a second, and a row
 * rebuilt between mouse-down and mouse-up loses the click. The refresh spinner is a class flip.
 */
function draw(): void {
  const html = renderPanel({ ...state, loading: false }, Date.now())
  if (html !== lastHtml) {
    root.innerHTML = html
    lastHtml = html
  }
  const button = root.querySelector<HTMLElement>('[data-refresh]')
  if (button) {
    button.classList.toggle('spinning', manualRefreshing)
    button.title = manualRefreshing ? 'Refreshing…' : 'Refresh'
  }
  if (state.menuFor) placeMenu()
}

function findTask(id: string) {
  return state.answer?.tasks.find((t) => t.id === id) ?? null
}

/** Where a right-click opened the menu (it opens at the cursor), or null to open under the button. */
let menuAt: { x: number; y: number } | null = null

function openMenu(id: string, kind: 'snooze' | 'ports' | 'stage' = 'snooze', at: { x: number; y: number } | null = null): void {
  if (state.menuFor === id && menuKind === kind && !at) return closeMenu()
  state.menuFor = id
  menuKind = kind
  menuAt = at
  customError = null
  drawMenu()
  draw()
  menu.querySelector<HTMLElement>('.mi')?.focus()
}

function drawMenu(): void {
  const task = state.menuFor ? findTask(state.menuFor) : null
  if (!task) return closeMenu()
  if (menuKind === 'stage') {
    const stage = state.stages[task.id]
    if (!stage) return closeMenu()
    menu.innerHTML = stageMenuHtml(task, stage, state.statuses)
    menu.hidden = false
    return
  }
  if (menuKind === 'ports') {
    const ports = state.ports[task.id]
    if (!ports) return closeMenu()
    menu.innerHTML = portsMenuHtml(task, ports)
    menu.hidden = false
    return
  }
  // A main thread on Active can go back to its section; a bot on Needs attention can be dismissed.
  const now = Date.now()
  const out = shelve(state.answer!.tasks, state.snoozes, state.tracker, now, state.sentBack)
  const sendBackTo = out.active.some((t) => t.id === task.id) ? sendBackLabel(task) : null
  const active = document.activeElement instanceof HTMLInputElement && menu.contains(document.activeElement) ? document.activeElement : null
  const typed = active ? { name: active.name, value: active.value, start: active.selectionStart, end: active.selectionEnd } : null
  menu.innerHTML = menuHtml(task, now, state.snoozes[task.id], customError, sendBackTo, state.stages[task.id] ?? null, state.statuses)
  const again = typed ? menu.querySelector<HTMLInputElement>(`input[name="${typed.name}"]`) : null
  if (typed && again) {
    again.value = typed.value
    again.focus()
    if (again.type === 'text') again.setSelectionRange(typed.start, typed.end)
  }
  menu.hidden = false
}

function closeMenu(): void {
  if (!state.menuFor) return
  state.menuFor = null
  menu.hidden = true
  draw()
}

/** Under the row's ⋯ button, flipped above it when there is no room below. */
function placeMenu(): void {
  const m = menu.getBoundingClientRect()
  if (menuAt) {
    // A context menu: at the cursor, kept inside the panel.
    menu.style.left = `${Math.max(6, Math.min(menuAt.x, window.innerWidth - m.width - 6))}px`
    menu.style.top = `${menuAt.y + m.height > window.innerHeight - 6 ? Math.max(6, menuAt.y - m.height) : menuAt.y}px`
    return
  }
  const attr = menuKind === 'ports' ? 'data-ports' : menuKind === 'stage' ? 'data-stage-menu' : 'data-menu'
  const button = root.querySelector<HTMLElement>(`[${attr}="${CSS.escape(state.menuFor ?? '')}"]`)
  if (!button) return closeMenu()
  const b = button.getBoundingClientRect()
  const left = Math.max(6, Math.min(b.right - m.width, window.innerWidth - m.width - 6))
  const below = b.bottom + 4
  const top = below + m.height > window.innerHeight - 6 ? Math.max(6, b.top - m.height - 4) : below
  menu.style.left = `${left}px`
  menu.style.top = `${top}px`
}

// ---- Data -----------------------------------------------------------------------------------

let seq = 0
let debounce: ReturnType<typeof setTimeout> | null = null
let wakeTimer: ReturnType<typeof setTimeout> | null = null

let prSeq = 0

/**
 * Whether an icon is a full square (opaque corners) that can fill its tile; a round or padded icon
 * (transparent corners) sits inset instead, so a circle does not touch the tile's edges.
 */
function measureBleed(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const size = 32
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0, size, size)
        const corners = [[1, 1], [size - 2, 1], [1, size - 2], [size - 2, size - 2]]
        resolve(corners.every(([x, y]) => ctx.getImageData(x!, y!, 1, 1).data[3]! > 200))
      } catch {
        resolve(false)
      }
    }
    img.onerror = () => resolve(false)
    img.src = src
  })
}

/** Project icons and groups, once per project (the worker caches them too). */
async function loadIcons(): Promise<void> {
  const missing = (state.answer?.tasks ?? []).some((t) => t.projectId && !(t.projectId in state.icons))
  if (!missing) return
  try {
    const found = await orca.plugin.request('projects.decor')
    const next = { ...state.icons }
    await Promise.all(
      Object.entries(found.icons).map(async ([id, src]) => {
        next[id] = src ? { src, bleed: await measureBleed(src) } : null
      })
    )
    state.icons = next
    state.groups = { ...state.groups, ...found.groups }
    draw()
  } catch {
    /* letter tiles stay */
  }
}

/** PRs after the list: GitHub is slow, so the list never waits on it. The worker caches 2 min. */
/** Portless routes per task: local and cheap (the worker caches 10 s), so read on every refresh. */
async function loadPorts(): Promise<void> {
  try {
    state.ports = await orca.plugin.request('tasks.ports')
    draw()
  } catch {
    /* no badges */
  }
}

async function loadStages(): Promise<void> {
  try {
    const answer = await orca.plugin.request('tasks.stages')
    state.stages = answer.stages
    state.stagePicked = answer.picked
    state.statuses = answer.statuses
    draw()
  } catch {
    /* no stage pills */
  }
}

async function changeStage(id: string, change: StageChange): Promise<void> {
  const before = state.stages[id]
  if (before) state.stages = { ...state.stages, [id]: { ...before, ...change } }
  if (change.status !== undefined) state.stagePicked = { ...state.stagePicked, [id]: Date.now() }
  closeMenu()
  draw()
  try {
    const answer = await orca.plugin.request('task.setStage', { workspaceId: id, ...change }, { timeoutMs: 30_000 })
    state.stages = answer.stages
    state.stagePicked = answer.picked
    state.statuses = answer.statuses
  } catch (e) {
    state.error = `Could not update the status: ${errorText(e)}`
    void loadStages()
  }
  draw()
}

/** Linked Jira tickets and their status (the worker caches 15 min); `stale` tasks re-read status. */
async function loadJira(stale: string[] = []): Promise<void> {
  try {
    state.jira = await orca.plugin.request('tasks.jira', { stale }, { timeoutMs: 60_000 })
    draw()
  } catch {
    /* no ticket badges */
  }
}

/** Local git state per task (the worker caches 30 s); `stale` tasks just stopped working. */
async function loadGit(stale: string[] = []): Promise<void> {
  try {
    state.git = await orca.plugin.request('tasks.git', { stale })
    draw()
  } catch {
    /* no git badges */
  }
}

/** The PR read the last refresh started, so a pressed refresh can wait for it too. */
let lastPrs: Promise<void> = Promise.resolve()
/** True from a refresh-button press until the list and the PRs are back (at least MIN_SPIN_MS). */
let manualRefreshing = false
const MIN_SPIN_MS = 700

/** The refresh button: spins until the worktrees and GitHub's PRs are both read again. */
async function manualRefresh(): Promise<void> {
  if (manualRefreshing) return
  manualRefreshing = true
  draw()
  const started = Date.now()
  try {
    await refresh(true)
    await lastPrs
  } finally {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SPIN_MS - (Date.now() - started))))
    manualRefreshing = false
    draw()
  }
}

async function loadPrs(force = false, stale: string[] = []): Promise<void> {
  const mine = ++prSeq
  try {
    const answer = await orca.plugin.request('tasks.prs', { force, stale }, { timeoutMs: 60_000 })
    if (mine !== prSeq) return
    state.prs = answer.prs
    state.prError = answer.error
    draw()
  } catch (e) {
    if (mine === prSeq) {
      state.prError = errorText(e)
      draw()
    }
  }
}

async function refresh(force = false): Promise<void> {
  let finished: string[] = []
  let finishedTasks: string[] = []
  const mine = ++seq
  state.loading = true
  draw()
  try {
    const answer: TasksAnswer = await orca.plugin.request('tasks.list')
    if (mine !== seq) return
    state.answer = answer
    state.snoozes = answer.snoozes
    state.sentBack = answer.sentBack
    state.currentId = answer.currentId
    const before = state.tracker
    state.tracker = trackWorking(before, answer.tasks, Date.now())
    // An agent that just stopped may have opened or pushed a PR: read its repo's PRs again.
    const stopped = answer.tasks.filter((t) => before[t.id]?.working && !state.tracker[t.id]?.working)
    finished = stopped.filter((t) => t.projectId).map((t) => t.projectId!)
    finishedTasks = stopped.map((t) => t.id)
    state.error = null
  } catch (e) {
    if (mine !== seq) return
    state.error = errorText(e)
  } finally {
    if (mine === seq) {
      state.loading = false
      if (state.menuFor) drawMenu()
      draw()
      armWakeTimer()
      if (state.answer) {
        void loadIcons()
        lastPrs = loadPrs(force, [...new Set(finished)])
        void loadPorts()
        void loadGit(force ? state.answer.tasks.map((t) => t.id) : finishedTasks)
        void loadJira(force ? state.answer.tasks.map((t) => t.id) : finishedTasks)
        void loadStages()
      }
    }
  }
}

function refreshSoon(): void {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => {
    debounce = null
    void refresh()
  }, REFRESH_DEBOUNCE_MS)
}

/** Redraws at the next wake or linger end, so shelves change while the panel is open. */
function armWakeTimer(): void {
  if (wakeTimer) clearTimeout(wakeTimer)
  wakeTimer = null
  if (!state.answer) return
  const now = Date.now()
  const { nextChangeAt } = shelve(state.answer.tasks, state.snoozes, state.tracker, now, state.sentBack)
  if (nextChangeAt === null) return
  wakeTimer = setTimeout(
    () => {
      wakeTimer = null
      draw()
      armWakeTimer()
    },
    Math.min(Math.max(nextChangeAt - now + 50, 0), MAX_TIMER_MS)
  )
}

async function saveUi(): Promise<void> {
  try {
    const { workingOpen, snoozedOpen, mainsOpen } = state
    await orca.storage.set(UI_KEY, { workingOpen, snoozedOpen, mainsOpen })
  } catch {
    /* only a preference */
  }
}

// ---- Actions --------------------------------------------------------------------------------

async function openTask(id: string): Promise<void> {
  state.currentId = id
  draw()
  try {
    await orca.plugin.request('task.open', { workspaceId: id })
  } catch (e) {
    state.error = `Could not open it: ${errorText(e)}`
    draw()
  }
}

async function snooze(id: string, until: number): Promise<void> {
  state.snoozes = { ...state.snoozes, [id]: until }
  closeMenu()
  armWakeTimer()
  try {
    state.snoozes = await orca.plugin.request('snooze.set', { workspaceId: id, until })
  } catch (e) {
    state.error = `Could not snooze: ${errorText(e)}`
    void refresh()
  }
  draw()
  armWakeTimer()
}

/** A main thread back to its section, or a bot out of sight, until it has new activity. */
async function sendBack(id: string): Promise<void> {
  state.sentBack = { ...state.sentBack, [id]: Date.now() }
  closeMenu()
  try {
    state.sentBack = await orca.plugin.request('thread.sendBack', { workspaceId: id })
  } catch (e) {
    state.error = `Could not send it back: ${errorText(e)}`
    void refresh()
  }
  draw()
  armWakeTimer()
}

async function unsnooze(id: string): Promise<void> {
  const next = { ...state.snoozes }
  delete next[id]
  state.snoozes = next
  closeMenu()
  armWakeTimer()
  try {
    state.snoozes = await orca.plugin.request('snooze.clear', { workspaceId: id })
  } catch (e) {
    state.error = `Could not unsnooze: ${errorText(e)}`
    void refresh()
  }
  draw()
  armWakeTimer()
}

// ---- Events ---------------------------------------------------------------------------------

root.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const more = target.closest<HTMLElement>('[data-menu]')
  if (more) {
    event.stopPropagation()
    return openMenu(more.dataset.menu!)
  }
  const pr = target.closest<HTMLElement>('[data-pr-url]')
  if (pr) {
    event.stopPropagation()
    void orca.shell?.openExternal(pr.dataset.prUrl!)
    return
  }
  const clearNote = target.closest<HTMLElement>('[data-note-clear]')?.closest<HTMLElement>('[data-open]')
  if (clearNote) {
    event.stopPropagation()
    return void changeStage(clearNote.dataset.open!, { comment: '' })
  }
  const stageMenu = target.closest<HTMLElement>('[data-stage-menu]')
  if (stageMenu) {
    event.stopPropagation()
    return openMenu(stageMenu.dataset.stageMenu!, 'stage')
  }
  const suggest = target.closest<HTMLElement>('[data-stage-suggest]')
  const suggestRow = suggest?.closest<HTMLElement>('[data-open]')
  if (suggest && suggestRow) {
    event.stopPropagation()
    return void changeStage(suggestRow.dataset.open!, { status: suggest.dataset.stageSuggest! })
  }
  const ticket = target.closest<HTMLElement>('[data-jira-url]')
  if (ticket) {
    event.stopPropagation()
    void orca.shell?.openExternal(ticket.dataset.jiraUrl!)
    return
  }
  const ports = target.closest<HTMLElement>('[data-ports]')
  if (ports) {
    event.stopPropagation()
    return openMenu(ports.dataset.ports!, 'ports')
  }
  if (target.closest('[data-refresh]')) return void manualRefresh()
  const toggle = target.closest<HTMLElement>('[data-toggle]')
  if (toggle) {
    if (toggle.dataset.toggle === 'working') state.workingOpen = !state.workingOpen
    if (toggle.dataset.toggle === 'snoozed') state.snoozedOpen = !state.snoozedOpen
    if (toggle.dataset.toggle === 'mains') state.mainsOpen = !state.mainsOpen
    draw()
    return void saveUi()
  }
  const row = target.closest<HTMLElement>('[data-open]')
  if (row) void openTask(row.dataset.open!)
})

// Right-click a row: the same menu as its ⋯ button, at the cursor.
root.addEventListener('contextmenu', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-open]')
  if (!row) return
  event.preventDefault()
  event.stopPropagation()
  openMenu(row.dataset.open!, 'snooze', { x: event.clientX, y: event.clientY })
})

root.addEventListener('keydown', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-open]')
  if (!row || event.target !== row) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    void openTask(row.dataset.open!)
  }
})

menu.addEventListener('click', (event) => {
  event.stopPropagation()
  const id = state.menuFor
  if (!id) return
  const target = event.target as HTMLElement
  const url = target.closest<HTMLElement>('[data-url]')
  if (url) {
    closeMenu()
    void orca.shell?.openExternal(url.dataset.url!)
    return
  }
  if (target.closest('[data-ports-panel]')) {
    closeMenu()
    void orca.plugin.request('task.showPorts', { workspaceId: id }).catch((e) => {
      state.error = errorText(e)
      draw()
    })
    return
  }
  if (target.closest('[data-start-dev]')) {
    closeMenu()
    void orca.plugin.request('task.startDev', { workspaceId: id }).catch((e) => {
      state.error = `Could not start the dev server: ${errorText(e)}`
      draw()
    })
    return
  }
  if (target.closest('[data-note-clear]')) return void changeStage(id, { comment: '' })
  const chip = target.closest<HTMLElement>('[data-set-stage]')
  if (chip) return void changeStage(id, { status: chip.dataset.setStage! })
  const preset = target.closest<HTMLElement>('[data-snooze]')
  if (preset) return void snooze(id, Number(preset.dataset.snooze))
  if (target.closest('[data-unsnooze]')) return void unsnooze(id)
  if (target.closest('[data-send-back]')) return void sendBack(id)
})

menu.addEventListener('submit', (event) => {
  event.preventDefault()
  const id = state.menuFor
  if (id && (event.target as HTMLElement).closest('[data-note]')) {
    const note = menu.querySelector<HTMLInputElement>('input[name="note"]')
    return void changeStage(id, { comment: (note?.value ?? '').trim() })
  }
  const input = menu.querySelector<HTMLInputElement>('input[name="wake"]')
  if (!id || !input) return
  const parsed = parseWakeTime(input.value, Date.now())
  if ('error' in parsed) {
    customError = parsed.error
    const value = input.value
    drawMenu()
    const again = menu.querySelector<HTMLInputElement>('input[name="wake"]')
    if (again) {
      again.value = value
      again.focus()
    }
    return placeMenu()
  }
  void snooze(id, parsed.at)
})

document.addEventListener('click', () => closeMenu())
document.addEventListener('contextmenu', () => closeMenu())
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenu()
})
window.addEventListener('resize', () => state.menuFor && placeMenu())
window.addEventListener('scroll', () => closeMenu(), true)

for (const name of ['workspace.created', 'workspace.removed', 'agent.status.changed'] as const) {
  orca.on(name, () => refreshSoon())
}
orca.on('workspace.changed', ({ context }) => {
  state.currentId = context?.workspaceId ?? null
  refreshSoon()
})

setInterval(() => {
  if (!state.loading) void refresh()
}, POLL_MS)

void orca.storage
  .get(UI_KEY)
  .then((ui) => {
    if (ui && typeof ui === 'object' && !Array.isArray(ui)) {
      const u = ui as Record<string, unknown>
      for (const key of ['workingOpen', 'snoozedOpen', 'mainsOpen'] as const) {
        if (typeof u[key] === 'boolean') state[key] = u[key]
      }
      draw()
    }
  })
  .catch(() => {})

draw()
void refresh()
