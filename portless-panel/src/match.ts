// Pure helpers shared by the worker and panel; no Node or Orca imports so both can load them.
import type { Route, RouteGroup } from './protocol'

/** True when `child` is `root` or inside it. Prefix-with-separator, so `/a/b` never matches `/a/bc`. */
export function isInside(child: string, root: string): boolean {
  const c = trimSlash(child)
  const r = trimSlash(root)
  if (!c || !r) return false
  return c === r || c.startsWith(r === '/' ? '/' : r + '/')
}

function trimSlash(p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}

export function byHostname(a: Route, b: Route): number {
  return a.hostname.localeCompare(b.hostname)
}

export type WorkspaceRow = { id: string; name: string; path: string; project?: string | null }

/** The workspace whose folder holds `cwd`, the deepest one when folders nest. */
export function ownerOf(cwd: string, workspaces: readonly WorkspaceRow[]): WorkspaceRow | null {
  let best: WorkspaceRow | null = null
  for (const ws of workspaces) {
    if (ws.path && isInside(cwd, ws.path) && (!best || ws.path.length > best.path.length)) best = ws
  }
  return best
}

export function tildify(p: string, home: string | undefined): string {
  if (home && isInside(p, home)) return '~' + p.slice(trimSlash(home).length)
  return p
}

/** Groups every route by its owner: a workspace, else its cwd, else "No process". */
export function groupRoutes(
  routes: readonly Route[],
  workspaces: readonly WorkspaceRow[],
  home: string | undefined
): RouteGroup[] {
  const groups = new Map<string, RouteGroup>()
  for (const route of routes) {
    let key: string
    let label: string
    let detail: string | null
    const owner = route.cwd ? ownerOf(route.cwd, workspaces) : null
    if (owner) {
      key = 'ws:' + owner.id
      label = owner.project && owner.project !== owner.name ? `${owner.project} · ${owner.name}` : owner.name
      detail = tildify(owner.path, home)
    } else if (route.cwd) {
      key = 'cwd:' + route.cwd
      label = tildify(route.cwd, home)
      detail = null
    } else {
      key = 'none'
      label = 'No process (alias)'
      detail = null
    }
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { key, label, detail, routes: [] }))
    group.routes.push(route)
  }
  const list = [...groups.values()]
  for (const g of list) g.routes.sort(byHostname)
  return list.sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label)))
}

/**
 * Shortens hostnames for display: drops `.localhost` and, when every name shares the same first
 * label (a branch prefix such as `checkout.`), drops that too and returns it as `prefix`.
 */
export function shortenHostnames(hostnames: readonly string[]): { prefix: string | null; names: string[] } {
  const bare = hostnames.map((h) => h.replace(/\.localhost$/, ''))
  const firsts = new Set(bare.map((h) => h.split('.')[0]))
  const shared = bare.length > 1 && firsts.size === 1 && bare.every((h) => h.split('.').length >= 2)
  if (!shared) return { prefix: null, names: bare }
  const prefix = [...firsts][0]!
  return { prefix, names: bare.map((h) => h.slice(prefix.length + 1)) }
}

/**
 * Index of the group's "main" route: the hostname with the fewest dot-separated labels.
 * Null when the group has fewer than two routes or the fewest is shared by two or more.
 */
export function pickMain(hostnames: readonly string[]): number | null {
  if (hostnames.length < 2) return null
  const counts = hostnames.map((h) => h.split('.').length)
  const fewest = Math.min(...counts)
  const at = counts.indexOf(fewest)
  return counts.indexOf(fewest, at + 1) === -1 ? at : null
}

/** Moves the group's main route (see `pickMain`) to the front; the rest keep their order. */
export function mainFirst<T extends { hostname: string }>(routes: readonly T[]): { routes: T[]; hasMain: boolean } {
  const at = pickMain(routes.map((r) => r.hostname))
  if (at === null) return { routes: [...routes], hasMain: false }
  return { routes: [routes[at]!, ...routes.slice(0, at), ...routes.slice(at + 1)], hasMain: true }
}

type RawRoute = { hostname?: unknown; url?: unknown; port?: unknown; pid?: unknown; registeredAt?: unknown }

/** Reads `portless list --json` output; throws on anything that is not `{ routes: [...] }`. */
export function parseRoutes(stdout: string): Omit<Route, 'cwd'>[] {
  const data = JSON.parse(stdout) as { routes?: unknown }
  if (!data || !Array.isArray(data.routes)) throw new Error('portless printed no "routes" list')
  return (data.routes as RawRoute[])
    .filter((r) => r && typeof r.hostname === 'string')
    .map((r) => ({
      hostname: r.hostname as string,
      url: typeof r.url === 'string' ? r.url : `https://${r.hostname as string}`,
      port: typeof r.port === 'number' ? r.port : Number(r.port) || 0,
      pid: typeof r.pid === 'number' && r.pid > 0 ? r.pid : null,
      registeredAt: typeof r.registeredAt === 'number' ? r.registeredAt : null
    }))
}

/** Reads `lsof -Fpn` output: `p<pid>` then `n<path>` lines. */
export function parseLsof(stdout: string): Map<number, string> {
  const out = new Map<number, string>()
  let pid: number | null = null
  for (const line of stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1)) || null
    else if (line.startsWith('n') && pid !== null && !out.has(pid)) out.set(pid, line.slice(1))
  }
  return out
}
