// Pure HTML rendering for the Portless URLs panel: state in, markup out. src/panel.ts puts it on the
// page and wires the clicks; tests read the strings in Node. Markup and class names follow the Tasks
// panel (sessions-panel/src/view.ts) so both share one stylesheet's look.
import { mainFirst, shortenHostnames } from './match'
import type { Route, RoutesAnswer } from './protocol'

export type ViewState = {
  answer: RoutesAnswer | null
  /** The focused workspace from `workspace.changed`, until the worker's answer names it. */
  focusName: string | null
  /** The worker did not answer. */
  error: string | null
  /** dev.start failed. */
  startError: string | null
  /** A dev.start request is in flight (Start and Restart are disabled). */
  starting: boolean
  /** The "All routes" shelf is open. */
  showAll: boolean
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

const svg = (body: string, cls = 'icon') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const icons = {
  chevron: svg('<path d="m9 18 6-6-6-6"/>', 'icon chevron'),
  refresh: svg(
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
  ),
  globe: svg('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
  terminal: svg('<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
  play: svg('<path d="M6 3 20 12 6 21z"/>'),
  external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 'icon open-icon')
}

/** "now", "4m", "6h", "2d", "3w", "5mo" (the Tasks panel's format). */
export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 45) return 'now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.round(h / 24)
  if (d < 14) return `${d}d`
  if (d < 60) return `${Math.round(d / 7)}w`
  return `${Math.round(d / 30)}mo`
}

function rowHtml(r: Route, name: string, main: boolean, compact: boolean, now: number): string {
  const cls = ['row', main ? 'main-route' : '', r.registeredAt ? '' : 'alias', compact ? 'compact' : ''].filter(Boolean).join(' ')
  const aside = r.registeredAt
    ? `<span class="time" title="Up ${ago(r.registeredAt, now)}">${ago(r.registeredAt, now)}</span>`
    : '<span class="pill tone-neutral">alias</span>'
  return `<button class="${cls}" data-url="${esc(r.url)}" title="${esc(r.url)}">
<span class="lead">${icons.globe}</span>
<span class="main"><span class="line1"><span class="name">${esc(name)}</span></span><span class="line2"><span class="port">→ localhost:${r.port}</span></span></span>
<span class="aside">${aside}</span>${icons.external}
</button>`
}

/** The routes, main route first, with the shared branch prefix taken off each name. */
export function routeRows(sorted: readonly Route[], now: number, compact = false): { html: string; prefix: string | null } {
  const { routes, hasMain } = mainFirst(sorted)
  const { prefix, names } = shortenHostnames(routes.map((r) => r.hostname))
  const html = routes.map((r, i) => rowHtml(r, names[i] || r.hostname, hasMain && i === 0, compact, now)).join('')
  return { html, prefix }
}

function allRoutesHtml(s: ViewState, a: RoutesAnswer, now: number): string {
  const total = a.groups.reduce((n, g) => n + g.routes.length, 0)
  const head = `<button class="shelf-h toggle${s.showAll ? ' open' : ''}" data-toggle="all" aria-expanded="${s.showAll}">${icons.chevron}<span>All routes</span><span class="count">${total}</span></button>`
  if (!s.showAll) return `<section class="shelf all">${head}</section>`
  const body = a.groups.length
    ? a.groups
        .map((g) => {
          const current = a.workspace && g.key === 'ws:' + a.workspace.id
          const { html, prefix } = routeRows(g.routes, now, true)
          const detail = g.detail || prefix ? `<div class="group-detail">${esc(g.detail ?? '')}${g.detail && prefix ? ' · ' : ''}${prefix ? `${esc(prefix)}.*` : ''}</div>` : ''
          return `<div class="group${current ? ' current' : ''}"><div class="group-h"><span class="group-name">${esc(g.label)}</span><span class="pill ${current ? 'tone-accent' : 'tone-neutral'}">${g.routes.length}</span></div>${detail}<div class="rows">${html}</div></div>`
        })
        .join('')
    : '<div class="empty"><span>portless has no routes.</span></div>'
  return `<section class="shelf all">${head}<div class="groups">${body}</div></section>`
}

export function renderPanel(s: ViewState, now: number): string {
  const a = s.answer
  const ok = a && !a.error ? a : null
  const name = a?.workspace?.name || s.focusName || 'No workspace'
  const wsId = ok?.workspace?.id ?? null
  const routes = ok?.routes ?? []
  const restart =
    wsId && routes.length
      ? `<button class="text-btn" data-start="${esc(wsId)}" title="Run dev.sh in a new terminal"${s.starting ? ' disabled' : ''}>${icons.terminal}<span>Restart</span></button>`
      : ''
  const head = `<header class="top">
  <div class="title">${icons.globe}<span class="title-text">${esc(name)}</span>${routes.length ? `<span class="count">${routes.length}</span>` : ''}</div>
  <div class="actions">${restart}<button class="icon-btn" data-refresh aria-label="Refresh" title="Refresh">${icons.refresh}</button></div>
</header>`
  const errors = [
    s.error ? `<div class="error" role="alert"><b>Worker did not answer</b>${esc(s.error)}</div>` : '',
    s.startError ? `<div class="error" role="alert"><b>Could not start dev</b>${esc(s.startError)}</div>` : '',
    a?.error
      ? `<div class="error${a.error.kind === 'missing' ? ' warning' : ''}" role="alert"><b>${a.error.kind === 'missing' ? 'portless not found' : 'portless failed'}</b>${esc(a.error.message)}</div>`
      : ''
  ].join('')
  if (!a) return `${head}${errors}${s.error ? '' : '<div class="skeleton"><i></i><i></i></div>'}`
  if (!ok) return `${head}${errors}`

  let mine: string
  if (routes.length) {
    const { html, prefix } = routeRows(routes, now)
    const tag = prefix ? `<span class="prefix">${esc(prefix)}.*</span>` : ''
    mine = `<section class="shelf mine"><div class="shelf-h"><span>This workspace</span>${tag}</div><div class="rows">${html}</div></section>`
  } else {
    // Laid out like a route row (tile, two lines, action on the right) so it sits in the same grid.
    const [what, hint] = ok.workspace
      ? ['No dev server running', 'No portless routes for this workspace.']
      : ['No local folder', 'Orca has no local folder for the focused workspace.']
    const start = wsId
      ? `<button class="btn sm" data-start="${esc(wsId)}" title="Run dev.sh in a new terminal"${s.starting ? ' disabled' : ''}>${s.starting ? `${icons.refresh}<span>Starting…</span>` : `${icons.play}<span>Start</span>`}</button>`
      : ''
    mine = `<section class="shelf mine"><div class="shelf-h"><span>This workspace</span></div><div class="empty-card${s.starting ? ' starting' : ''}">
<span class="lead">${icons.globe}</span>
<span class="main"><span class="empty-title">${what}</span><span class="empty-hint">${esc(hint)}</span></span>${start}
</div></section>`
  }
  return `${head}${errors}${mine}${allRoutesHtml(s, ok, now)}`
}
