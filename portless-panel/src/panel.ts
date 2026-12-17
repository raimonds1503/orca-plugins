// Portless URLs panel (HTML): the focused workspace's portless routes, refreshed every 5 s while the
// panel is visible. Holds the state, asks the worker, and wires clicks; src/view.ts draws.
import type { RoutesAnswer } from './protocol'
import { css } from './styles'
import { renderPanel, type ViewState } from './view'

const REFRESH_MS = 5000
const SHOW_ALL_KEY = 'showAll'
/** The refresh button spins at least this long, so a fast answer still reads as a refresh. */
const MIN_SPIN_MS = 500

const state: ViewState = { answer: null, focusName: null, error: null, startError: null, starting: false, showAll: false }
/** Focused workspace id from `workspace.changed`; undefined until the first event. */
let focusId: string | null | undefined

const style = document.createElement('style')
style.textContent = css
document.head.appendChild(style)
const root = document.createElement('main')
document.body.appendChild(root)

const errorText = (e: unknown) => (e as Error)?.message || String(e)

let lastHtml = ''
let spinning = false

/** Replaces the markup only when it changed, so a 5 s refresh never eats a click mid-press. */
function draw(): void {
  const html = renderPanel(state, Date.now())
  if (html !== lastHtml) {
    root.innerHTML = html
    lastHtml = html
  }
  const button = root.querySelector<HTMLElement>('[data-refresh]')
  if (button) {
    button.classList.toggle('spinning', spinning)
    button.title = spinning ? 'Refreshing…' : 'Refresh'
  }
}

let seq = 0
let loading = false

async function refresh(): Promise<void> {
  const mine = ++seq
  loading = true
  try {
    const answer: RoutesAnswer = await orca.plugin.request('routes.get', { workspaceId: focusId ?? null })
    if (mine !== seq) return
    state.answer = answer
    state.error = null
  } catch (e) {
    if (mine !== seq) return
    state.error = errorText(e)
  } finally {
    if (mine === seq) {
      loading = false
      draw()
    }
  }
}

async function manualRefresh(): Promise<void> {
  if (spinning) return
  spinning = true
  draw()
  const started = Date.now()
  try {
    await refresh()
  } finally {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SPIN_MS - (Date.now() - started))))
    spinning = false
    draw()
  }
}

/** Opens the "dev" terminal for the workspace. Called only from a button press. */
async function startDev(workspaceId: string): Promise<void> {
  if (state.starting) return
  state.starting = true
  state.startError = null
  draw()
  try {
    await orca.plugin.request('dev.start', { workspaceId })
  } catch (e) {
    state.startError = errorText(e)
  } finally {
    state.starting = false
    draw()
  }
  void refresh()
}

root.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  if (target.closest('[data-refresh]')) return void manualRefresh()
  const start = target.closest<HTMLButtonElement>('[data-start]')
  if (start) {
    if (!start.disabled) void startDev(start.dataset.start!)
    return
  }
  if (target.closest('[data-toggle="all"]')) {
    state.showAll = !state.showAll
    draw()
    try {
      localStorage.setItem(SHOW_ALL_KEY, String(state.showAll))
    } catch {
      /* only a preference */
    }
    return
  }
  const url = target.closest<HTMLElement>('[data-url]')
  if (url) void orca.shell?.openExternal(url.dataset.url!)
})

orca.on('workspace.changed', ({ context }) => {
  const id = context?.workspaceId ?? null
  const changed = focusId !== id
  focusId = id
  state.focusName = context?.displayName ?? null
  if (changed) {
    // A new workspace: drop the old one's routes rather than show them under the new name.
    if (state.answer && state.answer.workspace?.id !== id) state.answer = null
    draw()
    void refresh()
  }
})

setInterval(() => {
  if (document.visibilityState === 'visible' && !loading) void refresh()
}, REFRESH_MS)

// A preference only, kept in the panel's own localStorage (no storage capability needed).
try {
  state.showAll = localStorage.getItem(SHOW_ALL_KEY) === 'true'
} catch {
  /* stays collapsed */
}

draw()
// The first workspace.changed normally arrives at once; refresh anyway in case it does not.
void refresh()
