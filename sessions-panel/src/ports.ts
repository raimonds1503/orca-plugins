// Worker side: which workspaces have portless dev URLs, found the way the Portless URLs plugin
// finds them (`portless list --json`, then each route's process folder via lsof), and opening that
// plugin's panel through Orca's CLI. The parsing helpers are small copies of that plugin's, so the
// two plugins stay independent.
import { execFile } from 'node:child_process'
import { access, constants, readdir, realpath } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import type { TaskPorts } from './protocol'

const HOME = process.env.HOME ?? ''
/** Orca's worker may start without nvm's PATH, so these are tried after PATH. */
const EXTRA_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', join(HOME, '.local/bin'), join(HOME, '.bun/bin'), join(HOME, '.volta/bin')]

/** True when `child` is `root` or inside it (`/a/b` never matches `/a/bc`). */
export function isInside(child: string, root: string): boolean {
  const c = child.length > 1 ? child.replace(/\/+$/, '') : child
  const r = root.length > 1 ? root.replace(/\/+$/, '') : root
  if (!c || !r) return false
  return c === r || c.startsWith(r === '/' ? '/' : r + '/')
}

export type PortlessRoute = { hostname: string; url: string; port: number; pid: number | null }

/** Reads `portless list --json`; throws on anything that is not `{ routes: [...] }`. */
export function parseRoutes(stdout: string): PortlessRoute[] {
  const data = JSON.parse(stdout) as { routes?: unknown }
  if (!data || !Array.isArray(data.routes)) throw new Error('portless printed no "routes" list')
  return (data.routes as { hostname?: unknown; url?: unknown; port?: unknown; pid?: unknown }[])
    .filter((r) => r && typeof r.hostname === 'string')
    .map((r) => ({
      hostname: r.hostname as string,
      url: typeof r.url === 'string' ? r.url : `https://${r.hostname as string}`,
      port: typeof r.port === 'number' ? r.port : Number(r.port) || 0,
      pid: typeof r.pid === 'number' && r.pid > 0 ? r.pid : null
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

/** Routes per workspace: each route goes to the deepest workspace folder holding its process. */
export function routesByWorkspace(
  routes: readonly (PortlessRoute & { cwd: string | null })[],
  workspaces: readonly { id: string; path: string }[]
): Record<string, TaskPorts> {
  const out: Record<string, TaskPorts> = {}
  for (const route of routes) {
    if (!route.cwd) continue
    let owner: { id: string; path: string } | null = null
    for (const ws of workspaces) {
      if (ws.path && isInside(route.cwd, ws.path) && (!owner || ws.path.length > owner.path.length)) owner = ws
    }
    if (!owner) continue
    const entry = (out[owner.id] ??= { count: 0, routes: [] })
    entry.count++
    entry.routes.push({ hostname: route.hostname, url: route.url, port: route.port })
  }
  for (const entry of Object.values(out)) entry.routes.sort((a, b) => a.hostname.localeCompare(b.hostname))
  return out
}

type Ran = { stdout: string; failed: boolean }
function run(file: string, args: string[], env?: Record<string, string | undefined>): Promise<Ran> {
  return new Promise((resolve) => {
    execFile(file, args, { env, timeout: 8000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      resolve({ stdout: String(stdout), failed: !!error })
    )
  })
}

async function executable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

let portlessBin: string | null | undefined
async function findPortless(): Promise<string | null> {
  if (portlessBin && (await executable(portlessBin))) return portlessBin
  let nvm: string[] = []
  try {
    const root = join(HOME, '.nvm/versions/node')
    nvm = (await readdir(root)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => join(root, v, 'bin'))
  } catch {
    /* no nvm */
  }
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...EXTRA_DIRS, ...nvm]
  for (const dir of dirs) if (await executable(join(dir, 'portless'))) return (portlessBin = join(dir, 'portless'))
  return (portlessBin = null)
}

const real = async (p: string) => realpath(p).catch(() => p)
const PORTS_TTL_MS = 10_000
let portsCache: { at: number; key: string; value: Record<string, TaskPorts> } | null = null

/** Portless routes per workspace id; {} when portless is not installed. Cached 10 seconds. */
export async function workspacePorts(workspaces: readonly { id: string; path: string }[]): Promise<Record<string, TaskPorts>> {
  const key = workspaces.map((w) => w.id).join('|')
  if (portsCache && portsCache.key === key && Date.now() - portsCache.at < PORTS_TTL_MS) return portsCache.value
  const bin = await findPortless()
  if (!bin) return {}
  // portless is a Node script: its own folder (where nvm keeps `node`) goes first on PATH.
  const env = { ...process.env, PATH: [bin.replace(/\/[^/]+$/, ''), process.env.PATH ?? ''].filter(Boolean).join(delimiter) }
  const listed = await run(bin, ['list', '--json'], env)
  let routes: PortlessRoute[]
  try {
    routes = parseRoutes(listed.stdout)
  } catch {
    return {}
  }
  const pids = [...new Set(routes.map((r) => r.pid).filter((p): p is number => p !== null))]
  const cwds = new Map<number, string>()
  if (pids.length) {
    // lsof exits 1 when one pid is gone but still prints the others.
    const lsof = (await executable('/usr/sbin/lsof')) ? '/usr/sbin/lsof' : 'lsof'
    for (const [pid, cwd] of parseLsof((await run(lsof, ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fpn'])).stdout)) {
      cwds.set(pid, await real(cwd))
    }
  }
  const located = routes.map((r) => ({ ...r, cwd: r.pid !== null ? (cwds.get(r.pid) ?? null) : null }))
  const paths = await Promise.all(workspaces.map(async (w) => ({ id: w.id, path: await real(w.path) })))
  const value = routesByWorkspace(located, paths)
  portsCache = { at: Date.now(), key, value }
  return value
}

const ORCA_CLIS = ['/Applications/Orca.app/Contents/Resources/bin/orca', join(HOME, 'Applications/Orca.app/Contents/Resources/bin/orca')]

/**
 * Shows a plugin's panel in Orca's right sidebar, the plugin found by the id its key ends with
 * (`portless-panel` matches `local.portless-panel`). The plugin API cannot open a panel itself,
 * so this asks Orca's CLI.
 */
export async function openPluginPanel(pluginId: string, label: string): Promise<void> {
  let cli: string | null = null
  for (const path of [process.env.ORCA_CLI_COMMAND, ...ORCA_CLIS].filter((p): p is string => !!p)) {
    if (await executable(path)) {
      cli = path
      break
    }
  }
  if (!cli) throw new Error(`Orca's CLI was not found, so the ${label} panel could not be opened.`)
  const listed = await run(cli, ['plugin', 'list', '--json'])
  const plugins = (JSON.parse(listed.stdout || '{}') as { result?: { plugins?: { pluginKey: string; panels?: { id: string }[] }[] } }).result?.plugins ?? []
  const plugin = plugins.find((p) => p.pluginKey.endsWith(`.${pluginId}`))
  if (!plugin) throw new Error(`The ${label} plugin is not installed.`)
  const panel = plugin.panels?.[0]?.id ?? pluginId
  const opened = await run(cli, ['plugin', 'open', plugin.pluginKey, '--panel', panel, '--json'])
  if (opened.failed) throw new Error(`Orca could not open the ${label} panel.`)
}

/** The Portless URLs plugin's panel. */
export const openPortlessPanel = () => openPluginPanel('portless-panel', 'Portless URLs')
