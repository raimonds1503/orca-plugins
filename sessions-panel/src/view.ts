// Pure HTML rendering for the Tasks panel: state in, markup out. src/panel.ts puts it on the page
// and wires the clicks; tests read the strings in Node.
import { FOREVER, type GitState, type JiraInfo, type PrInfo, type ProjectIcon, type SentBack, type Task, type TaskPorts, type TasksAnswer, type StageDef, type TaskStage, type Snoozes } from './protocol'
import { attention, shelve, statusPill, type WorkTracker } from './shelve'
import { formatDay, formatWake, snoozePresets } from './time'

export type ViewState = {
  answer: TasksAnswer | null
  error: string | null
  loading: boolean
  snoozes: Snoozes
  /** Main threads sent back to their section (and bots dismissed), and when. */
  sentBack: SentBack
  tracker: WorkTracker
  workingOpen: boolean
  snoozedOpen: boolean
  mainsOpen: boolean
  /** The workspace Orca shows now, when its id matches a row. */
  currentId: string | null
  /** The row whose snooze menu is open (its row stays highlighted). */
  menuFor: string | null
  /** Project id -> its icon (null: none, so a letter tile). */
  icons: Record<string, ProjectIcon | null>
  /** Project id -> Orca sidebar group id (null: ungrouped). Projects in one group share a colour. */
  groups: Record<string, string | null>
  /** Task id -> its PR. */
  prs: Record<string, PrInfo>
  /** Task id -> its portless dev URLs. */
  ports: Record<string, TaskPorts>
  /** Task id -> its local git state. */
  git: Record<string, GitState>
  /** Task id -> the Jira ticket Orca has linked to it, with its status. */
  jira: Record<string, JiraInfo>
  /** Why PRs could not be read (gh missing or not logged in), or null. */
  prError: string | null
  stages: Record<string, TaskStage>
  stagePicked: Record<string, number>
  statuses: StageDef[]
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

const svg = (body: string, cls = 'icon') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const icons = {
  chevron: svg('<path d="m9 18 6-6-6-6"/>', 'icon chevron'),
  more: svg('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  refresh: svg(
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
  ),
  moon: svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
  branch: svg('<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  pr: svg('<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>'),
  prDraft: svg('<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M18 6V5"/><path d="M18 11v-1"/><line x1="6" x2="6" y1="9" y2="21"/>'),
  prMerged: svg('<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>'),
  prClosed: svg('<circle cx="6" cy="6" r="3"/><path d="M6 9v12"/><path d="m21 3-6 6"/><path d="m21 9-6-6"/><path d="M18 11.5V15"/><circle cx="18" cy="18" r="3"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  approved: svg('<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>'),
  changes: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 14h.01"/>'),
  infinity: svg('<path d="M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z"/>'),
  ticket: svg('<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>'),
  fileDiff: svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M9 10h6"/><path d="M12 13V7"/><path d="M9 17h6"/>'),
  arrowUp: svg('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'),
  arrowDown: svg('<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>'),
  globe: svg('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
  home: svg('<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  bot: svg('<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>'),
  flag: svg('<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>'),
  note: svg('<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>'),
  terminal: svg('<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
  back: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>'),
  sun: svg(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'
  )
}

/** "now", "4m", "6h", "2d", "3w", "5mo". */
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

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The branch, or null when it only repeats the task name (e.g. `user/fix-ga-events` for "Fix GA events"). */
export function branchLabel(t: Pick<Task, 'name' | 'branch'>): string | null {
  if (!t.branch) return null
  const last = slug(t.branch.split('/').pop() ?? '')
  const name = slug(t.name)
  if (!last || name.startsWith(last) || last.startsWith(name)) return null
  return t.branch
}

/** The dot's look: needs (amber, glowing), working (spinning), unread, done, or off (no dot). */
export function dotKind(t: Pick<Task, 'state' | 'unread'>): string {
  switch (t.state) {
    case 'permission':
      return 'needs'
    case 'working':
      return 'working'
    case 'done':
      return t.unread ? 'unread' : 'done'
    case 'active':
      // An open but quiet session says nothing worth a dot.
      return t.unread ? 'unread' : 'off'
    default:
      return t.unread ? 'unread' : 'off'
  }
}

/**
 * The colour class for a task's project: its Orca sidebar group's hue (every project in a group
 * shares it), `hue-none` for an ungrouped project, or the project's own hue when groups are unknown.
 */
export function colorClass(t: Pick<Task, 'project' | 'projectId' | 'name'>, s: Pick<ViewState, 'groups'>): string {
  if (t.projectId && t.projectId in s.groups) {
    const group = s.groups[t.projectId]
    return group ? `hue-${hue(group)}` : 'hue-none'
  }
  return `hue-${hue(t.project ?? t.name)}`
}

/** A main thread reads as its project ("acme-shop"), not its branch ("main"). */
export function title(t: Pick<Task, 'kind' | 'name' | 'project'>): string {
  return t.kind === 'main' ? (t.project ?? t.name) : t.name
}

/** The menu item that puts a main thread back in its section, or hides a bot; null for worktrees. */
export function sendBackLabel(t: Pick<Task, 'kind'>): string | null {
  return t.kind === 'main' ? 'Send back to Main threads' : t.kind === 'bot' ? 'Dismiss until new activity' : null
}

/** Second line: project and branch for a worktree, "main" for a main thread, "Bot" for a bot. */
function metaHtml(t: Task, s: ViewState): string {
  if (t.kind === 'main') {
    return `<span class="kind ${colorClass(t, s)}">${icons.home}<span>${esc(t.branch ?? 'main')}</span></span>`
  }
  if (t.kind === 'bot') return `<span class="kind">${icons.bot}<span>Bot</span></span>`
  const branch = branchLabel(t)
  return [
    t.project ? `<span class="project ${colorClass(t, s)}">${esc(t.project)}</span>` : '',
    branch ? `<span class="branch">${icons.branch}<span class="branch-text">${esc(branch)}</span></span>` : ''
  ]
    .filter(Boolean)
    .join('<span class="sep">·</span>')
}

/** One of 12 hues for a string, so each group (or project) keeps its colour. */
export function hue(name: string | null): number {
  let h = 0
  for (const c of name ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % 12
}

/** The project's favicon, or a tinted tile with its first letter; the status dot sits on its corner. */
function leadHtml(t: Task, s: ViewState): string {
  const icon = t.projectId ? s.icons[t.projectId] : null
  const letter = esc(((t.project ?? t.name).match(/[a-z0-9]/i)?.[0] ?? '?').toUpperCase())
  const face = icon ? `<img src="${esc(icon.src)}" alt="" />` : `<span class="letter">${letter}</span>`
  const kind = icon ? (icon.bleed ? ' has-icon bleed' : ' has-icon') : ''
  return `<span class="lead"><span class="avatar ${colorClass(t, s)}${kind}">${face}</span><span class="dot" aria-hidden="true"></span></span>`
}

const PR_ICON = { open: icons.pr, draft: icons.prDraft, merged: icons.prMerged, closed: icons.prClosed }
const PR_WORD = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' }
const CHECK_WORD = { passing: 'checks passing', failing: 'checks failing', pending: 'checks running' }

export function prHtml(pr: PrInfo | undefined): string {
  if (!pr) return ''
  const check = pr.checks
    ? `<span class="checks checks-${pr.checks}">${pr.checks === 'passing' ? icons.check : pr.checks === 'failing' ? icons.x : '<i></i>'}</span>`
    : ''
  const review = pr.review ? `<span class="review review-${pr.review}">${pr.review === 'approved' ? icons.approved : icons.changes}</span>` : ''
  const tip = [
    `#${pr.number} ${pr.title}`,
    PR_WORD[pr.state],
    pr.checks ? CHECK_WORD[pr.checks] : '',
    pr.review === 'approved' ? 'approved' : pr.review === 'changes' ? 'changes requested' : ''
  ]
    .filter(Boolean)
    .join(' · ')
  return `<button class="pr pr-${pr.state}" data-pr-url="${esc(pr.url)}" title="${esc(tip)}">${PR_ICON[pr.state]}<span>#${pr.number}</span>${check}${review}</button>`
}

/** The linked Jira ticket: key and status, coloured To Do / In Progress / Done; pressing opens it. */
export function jiraHtml(j: JiraInfo | undefined): string {
  if (!j) return ''
  const status = j.status ? `<span class="jira-status">${esc(j.status.name)}</span>` : ''
  const tip = [j.key, j.title.replace(new RegExp(`^${j.key}\\s*`), ''), j.status?.name].filter(Boolean).join(' · ')
  return `<button class="jira jira-${j.status?.category ?? 'unknown'}" data-jira-url="${esc(j.url)}" title="${esc(tip)}">${icons.ticket}<span class="jira-key">${esc(j.key)}</span>${status}</button>`
}

/** Small git badges: uncommitted files, commits not pushed, commits behind (as of the last fetch). */
export function gitHtml(g: GitState | undefined): string {
  if (!g) return ''
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const parts: string[] = []
  if (g.dirty) parts.push(`<span class="git git-dirty" title="${plural(g.dirty, 'uncommitted change', 'uncommitted changes')}"><i></i>${g.dirty}</span>`)
  if (g.unpushed) {
    const tip = g.upstream ? `${plural(g.unpushed, 'commit', 'commits')} not pushed` : `${plural(g.unpushed, 'commit', 'commits')} not pushed (branch never pushed)`
    parts.push(`<span class="git git-ahead" title="${tip}">${icons.arrowUp}${g.unpushed}</span>`)
  }
  if (g.behind) parts.push(`<span class="git git-behind" title="${plural(g.behind, 'commit', 'commits')} behind its upstream, as of the last fetch">${icons.arrowDown}${g.behind}</span>`)
  return parts.length ? `<span class="gits">${icons.fileDiff}${parts.join('')}</span>` : ''
}

/** A small globe with the route count; pressing it opens a menu of the task's portless URLs. */
export function portsHtml(id: string, ports: TaskPorts | undefined): string {
  if (!ports || ports.count === 0) return ''
  const tip = `${ports.count} portless URL${ports.count === 1 ? '' : 's'}`
  return `<button class="ports" data-ports="${esc(id)}" title="${esc(tip)}">${icons.globe}<span>${ports.count}</span></button>`
}

/**
 * Display names for hostnames, as the Portless URLs panel shows them: `.localhost` dropped, a label
 * every name shares in front (a branch such as `favourites.`) dropped too, and the main route (the
 * only one with the fewest labels) first.
 */
export function routeNames(routes: readonly { hostname: string }[]): { order: number[]; names: string[]; prefix: string | null } {
  const bare = routes.map((r) => r.hostname.replace(/\.localhost$/, ''))
  const firsts = new Set(bare.map((h) => h.split('.')[0]))
  const shared = bare.length > 1 && firsts.size === 1 && bare.every((h) => h.split('.').length >= 2)
  const prefix = shared ? [...firsts][0]! : null
  const names = prefix ? bare.map((h) => h.slice(prefix.length + 1)) : bare
  const labels = names.map((n) => n.split('.').length)
  const fewest = Math.min(...labels)
  const main = labels.filter((l) => l === fewest).length === 1 ? labels.indexOf(fewest) : -1
  const order = routes.map((_, i) => i)
  if (main > 0) {
    order.splice(order.indexOf(main), 1)
    order.unshift(main)
  }
  return { order, names, prefix }
}

/** The popover for a task's portless URLs: each opens in the browser; the last item shows the panel. */
export function portsMenuHtml(t: Task, ports: TaskPorts): string {
  const { order, names, prefix } = routeNames(ports.routes)
  const items = order
    .map((i, at) => {
      const r = ports.routes[i]!
      const main = at === 0 && order.length > 1 ? ' main-route' : ''
      return `<button class="mi url${main}" role="menuitem" data-url="${esc(r.url)}" title="${esc(r.url)}">${icons.globe}<span>${esc(names[i]!)}</span><span class="hint">:${r.port}</span></button>`
    })
    .join('')
  const tag = prefix ? ` <span class="prefix">${esc(prefix)}.*</span>` : ''
  return `<div class="menu-title">${icons.globe}<span>Portless · <b>${esc(title(t))}</b>${tag}</span></div>
${items}
<div class="menu-sep"></div>
<button class="mi" role="menuitem" data-ports-panel>${icons.back}<span>Show in Portless URLs panel</span></button>`
}

export function wakeLabel(at: number, now: number): string {
  return at >= FOREVER ? 'Forever' : formatWake(at, now)
}

const DEFAULT_STATUS = 'in-progress'

const STATUS_COLORS: Record<string, string> = {
  neutral: 'var(--muted)',
  blue: '#3b82f6',
  sky: '#0ea5e9',
  violet: '#8b5cf6',
  amber: '#f59e0b',
  emerald: '#10b981',
  rose: '#f43f5e',
  zinc: '#8e8e96',
  'conductor-done': '#c7a594',
  'conductor-review': '#16a34a',
  'conductor-progress': '#d4a300'
}

const lucide = (body: string) => svg(body, 'icon stage-icon')
const small = (body: string) => `<svg class="icon stage-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true">${body}</svg>`
const RING = '<circle cx="12" cy="12" r="10"/>'
const SMALL_RING = '<circle cx="6" cy="6" r="4.9" stroke="currentColor" stroke-width="1.45"/>'
const CHECK_FILLED = small('<circle cx="6" cy="6" r="5.1" fill="currentColor"/><path d="M4 6.05 5.25 7.25 8.05 4.7" stroke="white" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>')
const CHECK_RING = small(`${SMALL_RING}<path d="M4.15 6.05 5.25 7.05 7.7 4.75" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`)
const PROGRESS_RING = small(`${SMALL_RING}<path d="M6 3.75v2.7" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>`)

const STATUS_ICONS: Record<string, string> = {
  circle: lucide(RING),
  'circle-dot': lucide(`${RING}<circle cx="12" cy="12" r="1"/>`),
  'circle-progress': PROGRESS_RING,
  'circle-dashed': lucide(
    '<path d="M10.1 2.182a10 10 0 0 1 3.8 0"/><path d="M13.9 21.818a10 10 0 0 1-3.8 0"/><path d="M17.609 3.721a10 10 0 0 1 2.69 2.7"/><path d="M2.182 13.9a10 10 0 0 1 0-3.8"/><path d="M20.279 17.609a10 10 0 0 1-2.7 2.69"/><path d="M21.818 10.1a10 10 0 0 1 0 3.8"/><path d="M3.721 6.391a10 10 0 0 1 2.7-2.69"/><path d="M6.391 20.279a10 10 0 0 1-2.69-2.7"/>'
  ),
  'circle-ellipsis': lucide(`${RING}<path d="M17 12h.01"/><path d="M12 12h.01"/><path d="M7 12h.01"/>`),
  'git-pull-request': CHECK_RING,
  timer: lucide('<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>'),
  flag: lucide('<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>'),
  'circle-alert': lucide(`${RING}<line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>`),
  'circle-pause': lucide(`${RING}<line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/>`),
  'circle-play': lucide(`<path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z"/>${RING}`),
  'circle-check': CHECK_FILLED,
  ban: lucide(`${RING}<path d="M4.929 4.929 19.07 19.071"/>`),
  'conductor-done': CHECK_FILLED,
  'conductor-review': CHECK_RING,
  'conductor-progress': PROGRESS_RING
}

const stageIcon = (def: StageDef) => STATUS_ICONS[def.icon] ?? STATUS_ICONS.circle!

type StageView = Pick<ViewState, 'stages' | 'stagePicked' | 'prs' | 'statuses'>

export function stageDef(status: string, statuses: readonly StageDef[]): StageDef {
  return statuses.find((s) => s.id === status) ?? { id: status, label: status.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()), color: 'neutral', icon: 'circle' }
}

const stageColor = (def: StageDef) => STATUS_COLORS[def.color] ?? (/^#[0-9a-f]{3,8}$/i.test(def.color) ? def.color : 'var(--teal)')

export function suggestedStage(stage: TaskStage | undefined, picked: boolean, pr: PrInfo | undefined, statuses: readonly StageDef[]): string | null {
  if (!stage || picked || stage.status !== DEFAULT_STATUS) return null
  const next = pr?.state === 'merged' ? 'completed' : pr?.state === 'open' ? 'in-review' : null
  return next && statuses.some((s) => s.id === next) ? next : null
}

export function stageHtml(t: Task, s: StageView): string {
  const stage = s.stages[t.id]
  if (!stage) return ''
  const current = stageDef(stage.status, s.statuses)
  const pill =
    stage.status === DEFAULT_STATUS
      ? ''
      : `<button class="stage" style="--stage:${stageColor(current)}" data-stage-menu="${esc(t.id)}" title="${esc(`Orca status: ${current.label}. Press to change it.`)}">${stageIcon(current)}${esc(current.label)}</button>`
  const next = suggestedStage(stage, !!s.stagePicked[t.id], s.prs[t.id], s.statuses)
  if (!next) return pill
  const def = stageDef(next, s.statuses)
  return `${pill}<button class="stage stage-suggest" style="--stage:${stageColor(def)}" data-stage-suggest="${esc(next)}" title="${esc(`Suggested from its PR. Press to set Orca's status to ${def.label}.`)}">${stageIcon(def)}${esc(def.label)}?</button>`
}

export function stageMenuHtml(t: Task, stage: TaskStage, statuses: readonly StageDef[]): string {
  const list = statuses.some((d) => d.id === stage.status) ? statuses : [...statuses, stageDef(stage.status, statuses)]
  const items = list
    .map(
      (d) =>
        `<button class="mi stage-mi${d.id === stage.status ? ' on' : ''}" style="--stage:${stageColor(d)}" role="menuitemradio" aria-checked="${d.id === stage.status}" data-set-stage="${esc(d.id)}">${stageIcon(d)}<span>${esc(d.label)}</span>${d.id === stage.status ? icons.check : ''}</button>`
    )
    .join('')
  return `<div class="menu-title">${icons.flag}<span>Status of <b>${esc(title(t))}</b></span></div>${items}`
}

export function noteHtml(t: Task, s: StageView): string {
  const pill = stageHtml(t, s)
  const note = s.stages[t.id]?.comment.trim()
  if (!pill && !note) return ''
  return `<div class="task-note">${pill || icons.note}${note ? `<span class="note-text" title="${esc(note)}">${esc(note)}</span><button class="note-clear" data-note-clear aria-label="Clear note" title="Clear note">${icons.x}</button>` : ''}</div>`
}

function pillHtml(t: Task): string {
  const pill = statusPill(t)
  return pill ? `<span class="pill tone-${pill.tone}">${esc(pill.label)}</span>` : ''
}

function rowClasses(t: Task, s: ViewState, extra: string): string {
  const attn = extra === '' ? attention(t) : null
  return [
    'row',
    `dot-${dotKind(t)}`,
    attn ? `attn attn-${attn}` : '',
    t.unread ? 'unread' : '',
    s.currentId === t.id ? 'current' : '',
    s.menuFor === t.id ? 'menu-open' : '',
    extra
  ]
    .filter(Boolean)
    .join(' ')
}

const moreButton = (t: Task) =>
  `<button class="more" data-menu="${esc(t.id)}" aria-label="Snooze ${esc(title(t))}" title="Snooze…">${icons.more}</button>`

export function rowHtml(t: Task, s: ViewState, now: number, wakeAt?: number): string {
  const meta = metaHtml(t, s)
  const forever = wakeAt !== undefined && wakeAt >= FOREVER
  const aside =
    wakeAt !== undefined
      ? `<span class="wake${forever ? ' forever' : ''}" title="${esc(forever ? 'Snoozed until you unsnooze it' : `Wakes ${new Date(wakeAt).toLocaleString()}`)}">${forever ? icons.infinity : icons.moon}${esc(wakeLabel(wakeAt, now))}</span>`
      : t.lastActivityAt
        ? `<span class="time" title="${esc(new Date(t.lastActivityAt).toLocaleString())}">${ago(t.lastActivityAt, now)}</span>`
        : ''
  return `<div class="${rowClasses(t, s, wakeAt !== undefined ? 'snoozed' : '')}" role="button" tabindex="0" data-open="${esc(t.id)}">
  ${leadHtml(t, s)}
  <div class="main">
    <div class="line1"><span class="name" title="${esc(title(t))}">${esc(title(t))}</span>${wakeAt === undefined ? pillHtml(t) : ''}</div>
    <div class="line2"><span class="meta">${meta}</span>${jiraHtml(s.jira[t.id])}${gitHtml(s.git[t.id])}${portsHtml(t.id, s.ports[t.id])}${prHtml(s.prs[t.id])}</div>
    ${noteHtml(t, s)}
  </div>
  <div class="aside">${aside}${moreButton(t)}</div>
</div>`
}

/** A one-line row for the Working shelf and the Main threads section. */
export function compactRowHtml(t: Task, s: ViewState, now: number): string {
  const right =
    t.state === 'working'
      ? '<span class="time live">working</span>'
      : t.lastActivityAt
        ? `<span class="time">${ago(t.lastActivityAt, now)}</span>`
        : ''
  return `<div class="${rowClasses(t, s, 'compact')}" role="button" tabindex="0" data-open="${esc(t.id)}">
  ${leadHtml(t, s)}
  <div class="main"><div class="line1"><span class="name" title="${esc(title(t))}">${esc(title(t))}</span>${
    t.kind === 'worktree' && t.project ? `<span class="project ${colorClass(t, s)}">${esc(t.project)}</span>` : t.kind === 'main' ? `<span class="kind">${icons.home}</span>` : ''
  }${gitHtml(s.git[t.id])}${portsHtml(t.id, s.ports[t.id])}${prHtml(s.prs[t.id])}</div></div>
  <div class="aside">${right}${moreButton(t)}</div>
</div>`
}

function shelfHeader(key: string, label: string, count: number, open: boolean | null): string {
  const inner = `${open === null ? '' : icons.chevron}<span class="shelf-label">${label}</span><span class="count">${count}</span>`
  return open === null
    ? `<div class="shelf-h">${inner}</div>`
    : `<button class="shelf-h toggle${open ? ' open' : ''}" data-toggle="${key}" aria-expanded="${open}">${inner}</button>`
}

/** Rows the panel shows, in any section (hidden bots left out). */
function visibleCount(s: ViewState, now: number): number {
  const out = shelve(s.answer!.tasks, s.snoozes, s.tracker, now, s.sentBack)
  return out.active.length + out.working.length + out.snoozed.length + out.mains.length
}

export function renderPanel(s: ViewState, now: number): string {
  const head = `<header class="top">
  <div class="title">Tasks${s.answer ? `<span class="count">${visibleCount(s, now)}</span>` : ''}</div>
  <button class="icon-btn" data-refresh aria-label="Refresh" title="Refresh">${icons.refresh}</button>
</header>`
  const error = s.error ? `<div class="error" role="alert">${esc(s.error)}</div>` : ''
  if (!s.answer) {
    return `${head}${error}${s.error ? '' : '<div class="skeleton"><i></i><i></i><i></i></div>'}`
  }
  const shelves = shelve(s.answer.tasks, s.snoozes, s.tracker, now, s.sentBack)
  const wanting = shelves.active.filter((t) => attention(t))
  const rest = shelves.active.filter((t) => !attention(t))
  const inbox = wanting.length
    ? `<section class="shelf inbox">${shelfHeader('inbox', 'Needs attention', wanting.length, null)}<div class="rows cards">${wanting.map((t) => rowHtml(t, s, now)).join('')}</div></section>`
    : ''
  const active = rest.length
    ? rest.map((t) => rowHtml(t, s, now)).join('')
    : `<div class="empty">${icons.check}<span>${wanting.length ? 'Nothing else is open.' : 'All clear. Nothing is waiting on you.'}</span></div>`
  const working = shelves.working.length
    ? `<section class="shelf working">${shelfHeader('working', 'Working', shelves.working.length, s.workingOpen)}${
        s.workingOpen ? `<div class="rows">${shelves.working.map((t) => compactRowHtml(t, s, now)).join('')}</div>` : ''
      }</section>`
    : ''
  const snoozed = shelves.snoozed.length
    ? `<section class="shelf snoozed">${shelfHeader('snoozed', 'Snoozed', shelves.snoozed.length, s.snoozedOpen)}${
        s.snoozedOpen ? `<div class="rows">${shelves.snoozed.map((t) => rowHtml(t, s, now, t.wakeAt)).join('')}</div>` : ''
      }</section>`
    : ''
  const mains = shelves.mains.length
    ? `<section class="shelf home mains">${shelfHeader('mains', 'Main threads', shelves.mains.length, s.mainsOpen)}${
        s.mainsOpen ? `<div class="rows">${shelves.mains.map((t) => compactRowHtml(t, s, now)).join('')}</div>` : ''
      }</section>`
    : ''
  const truncated =
    (s.answer.truncated ? '<div class="note">Orca cut the list short; some tasks may be missing.</div>' : '') +
    (s.prError ? `<div class="note">PRs unavailable: ${esc(s.prError)}</div>` : '')
  return `${head}${error}
${inbox}<section class="shelf active">${shelfHeader('active', 'Active', rest.length, null)}<div class="rows">${active}</div></section>
${working}${mains}${snoozed}${truncated}`
}

const pad = (n: number) => String(n).padStart(2, '0')
/** A `datetime-local` value: `YYYY-MM-DDTHH:MM` in local time. */
export function localInputValue(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** The snooze popover for one task; `sendBackTo` is the label of a send-back (or dismiss) item. */
export function menuHtml(
  t: Task,
  now: number,
  wakeAt: number | undefined,
  customError: string | null,
  sendBackTo: string | null = null,
  stage: TaskStage | null = null,
  statuses: readonly StageDef[] = []
): string {
  const presets = snoozePresets(now)
    .map(
      (p) =>
        `<button class="mi" role="menuitem" data-snooze="${p.at}"><span>${esc(p.label)}</span><span class="hint">${esc(p.id === '1h' || p.id === '3h' ? formatWake(p.at, now) : formatDay(p.at))}</span></button>`
    )
    .join('')
  const forever = `<button class="mi" role="menuitem" data-snooze="${FOREVER}">${icons.infinity}<span>Forever</span><span class="hint">until unsnoozed</span></button>`
  const tomorrow = snoozePresets(now)[2]!.at
  const back = sendBackTo
    ? `<button class="mi send-back" role="menuitem" data-send-back>${icons.back}<span>${esc(sendBackTo)}</span></button><div class="menu-sep"></div>`
    : ''
  const dev =
    t.kind === 'bot'
      ? ''
      : `<button class="mi" role="menuitem" data-start-dev>${icons.terminal}<span>Start dev server</span><span class="hint">dev.sh</span></button><div class="menu-sep"></div>`
  const stageSection = stage
    ? `<div class="menu-title">${icons.flag}<span>Status</span></div>
<div class="stage-chips">${[...statuses, ...(statuses.some((d) => d.id === stage.status) ? [] : [stageDef(stage.status, statuses)])]
        .map((d) => `<button class="chip${d.id === stage.status ? ' on' : ''}" style="--stage:${stageColor(d)}" role="menuitemradio" aria-checked="${d.id === stage.status}" data-set-stage="${esc(d.id)}">${stageIcon(d)}${esc(d.label)}</button>`)
        .join('')}</div>
<form class="custom note-form" data-note>
  <input type="text" name="note" aria-label="Note" placeholder="Note: what does it need?" value="${esc(stage.comment)}" maxlength="200" />
  <button type="submit" class="btn">Save</button>${stage.comment ? '<button type="button" class="btn ghost" data-note-clear>Clear</button>' : ''}
</form>
<div class="menu-sep"></div>`
    : ''
  return `${dev}${stageSection}<div class="menu-title">${icons.moon}<span>Snooze <b>${esc(title(t))}</b></span></div>
${back}${presets}
${forever}
<div class="menu-sep"></div>
<form class="custom" data-custom>
  <input type="datetime-local" name="wake" aria-label="Custom wake time" value="${localInputValue(tomorrow)}" min="${localInputValue(now)}" />
  <button type="submit" class="btn">Snooze</button>
</form>
${customError ? `<div class="menu-err" role="alert">${esc(customError)}</div>` : ''}
${wakeAt !== undefined ? `<div class="menu-sep"></div><button class="mi wake-now" role="menuitem" data-unsnooze>${icons.sun}<span>Unsnooze</span><span class="hint">${esc(wakeLabel(wakeAt, now))}</span></button>` : ''}`
}
