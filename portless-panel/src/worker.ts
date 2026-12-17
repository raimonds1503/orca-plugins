// Runs `portless list --json`, finds each route's process folder with lsof, and answers the
// panel with the focused workspace's routes plus every route grouped by owner.
import { execFile } from 'node:child_process'
import { access, constants, readdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { byHostname, groupRoutes, isInside, parseLsof, parseRoutes, type WorkspaceRow } from './match'
import type { DevStartAnswer, Route, RoutesAnswer } from './protocol'

const HOME = homedir()
/** Orca's worker may start without nvm's PATH, so these are tried after PATH. */
const EXTRA_DIRS = [
  join(HOME, '.nvm/versions/node/v24.19.0/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(HOME, '.local/bin'),
  join(HOME, '.bun/bin'),
  join(HOME, '.volta/bin')
]

type ExecResult = { stdout: string; stderr: string; code: number | null; error?: NodeJS.ErrnoException }

function run(file: string, args: string[], env?: NodeJS.ProcessEnv, timeout = 8000): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(file, args, { env, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      const err = error as (NodeJS.ErrnoException & { code?: unknown }) | null
      resolve({
        stdout: String(stdout),
        stderr: String(stderr),
        code: err ? (typeof err.code === 'number' ? err.code : null) : 0,
        error: err ?? undefined
      })
    })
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

/** Other nvm-installed Node versions, newest first, in case the pinned one moves. */
async function nvmDirs(): Promise<string[]> {
  const root = join(HOME, '.nvm/versions/node')
  try {
    const names = await readdir(root)
    return names
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((n) => join(root, n, 'bin'))
  } catch {
    return []
  }
}

let cachedBinary: string | null = null

async function findPortless(): Promise<string | null> {
  if (cachedBinary && (await executable(cachedBinary))) return cachedBinary
  const override = process.env.PORTLESS_BIN
  const pathDirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  const candidates = [
    ...(override ? [override] : []),
    ...[...pathDirs, ...EXTRA_DIRS, ...(await nvmDirs())].map((d) => join(d, 'portless'))
  ]
  for (const c of candidates) {
    if (await executable(c)) return (cachedBinary = c)
  }
  return null
}

/** pid -> cwd; pids that leave portless's list are dropped on the next fetch. */
const cwdCache = new Map<number, string | null>()
const realCache = new Map<string, string>()

async function real(p: string): Promise<string> {
  const hit = realCache.get(p)
  if (hit) return hit
  let r = p
  try {
    r = await realpath(p)
  } catch {
    /* keep it as written */
  }
  realCache.set(p, r)
  return r
}

async function cwdsFor(pids: number[]): Promise<Map<number, string | null>> {
  for (const pid of [...cwdCache.keys()]) if (!pids.includes(pid)) cwdCache.delete(pid)
  const missing = pids.filter((p) => !cwdCache.has(p))
  if (missing.length) {
    const lsof = (await executable('/usr/sbin/lsof')) ? '/usr/sbin/lsof' : 'lsof'
    // lsof exits 1 when one pid is gone but still prints the others.
    const res = await run(lsof, ['-a', '-p', missing.join(','), '-d', 'cwd', '-Fpn'])
    const found = parseLsof(res.stdout)
    for (const pid of missing) {
      const cwd = found.get(pid)
      cwdCache.set(pid, cwd ? await real(cwd) : null)
    }
  }
  return new Map(pids.map((p) => [p, cwdCache.get(p) ?? null]))
}

async function listWorkspaces(orca: OrcaWorkerApi): Promise<WorkspaceRow[]> {
  try {
    const { workspaces } = await orca.host.call('workspace.list')
    const rows: WorkspaceRow[] = []
    for (const ws of workspaces) {
      // Only this machine's folders can hold a local process.
      if (ws.hostId && ws.hostId !== 'local') continue
      if (!ws.path) continue
      rows.push({ id: ws.id, name: ws.name, project: ws.project ?? null, path: await real(ws.path) })
    }
    return rows
  } catch {
    return []
  }
}

async function focusedId(orca: OrcaWorkerApi, given: string | null | undefined): Promise<string | null> {
  if (given) return given
  try {
    const ctx = await orca.host.call('workspace.readContext')
    return ctx?.workspaceId ?? null
  } catch {
    return null
  }
}

export async function getRoutes(orca: OrcaWorkerApi, workspaceId?: string | null): Promise<RoutesAnswer> {
  const [workspaces, id] = await Promise.all([listWorkspaces(orca), focusedId(orca, workspaceId)])
  const ws = id ? (workspaces.find((w) => w.id === id) ?? null) : null
  const base: RoutesAnswer = {
    error: null,
    workspace: ws ? { id: ws.id, name: ws.name, path: ws.path } : null,
    routes: [],
    groups: [],
    binary: null,
    fetchedAt: Date.now()
  }

  const binary = await findPortless()
  if (!binary) {
    return {
      ...base,
      error: {
        kind: 'missing',
        message: 'portless was not found on PATH or in ~/.nvm. Install it (npm i -g portless) or set PORTLESS_BIN.'
      }
    }
  }
  base.binary = binary

  // portless is a Node script: put its own folder (where nvm keeps `node`) first on PATH.
  const env = { ...process.env, PATH: [dirname(binary), process.env.PATH ?? ''].filter(Boolean).join(delimiter) }
  const res = await run(binary, ['list', '--json'], env)
  if (res.error && !res.stdout.trim()) {
    const why = res.stderr.trim().split('\n').slice(-3).join(' ') || res.error.message
    return { ...base, error: { kind: 'failed', message: `portless list failed: ${why}` } }
  }
  let raw: Omit<Route, 'cwd'>[]
  try {
    raw = parseRoutes(res.stdout)
  } catch (e) {
    return { ...base, error: { kind: 'failed', message: `Could not read portless output: ${(e as Error).message}` } }
  }

  const pids = [...new Set(raw.map((r) => r.pid).filter((p): p is number => p !== null))]
  const cwds = await cwdsFor(pids)
  const routes: Route[] = raw.map((r) => ({ ...r, cwd: r.pid !== null ? (cwds.get(r.pid) ?? null) : null }))

  return {
    ...base,
    routes: ws ? routes.filter((r) => r.cwd !== null && isInside(r.cwd, ws.path)).sort(byHostname) : [],
    groups: groupRoutes(routes, workspaces, HOME)
  }
}

/** Runs through `sh` with $HOME expanded by the shell, so it does not depend on the zsh `dev` alias. */
export const DEV_COMMAND = 'sh "$HOME/.local/bin/dev.sh"'

/** Opens a "dev" terminal in the workspace running dev.sh, then focuses it so the owner sees it. */
export async function startDev(orca: OrcaWorkerApi, workspaceId: string): Promise<DevStartAnswer> {
  if (typeof workspaceId !== 'string' || !workspaceId) throw new Error('No workspace is focused.')
  const { terminalId } = await orca.host.call('terminal.create', { workspaceId, title: 'dev', command: DEV_COMMAND })
  try {
    const { focused } = await orca.host.call('terminal.focus', { terminalId })
    return { terminalId, focused }
  } catch (e) {
    throw new Error(`dev.sh started in a new terminal, but Orca could not focus it: ${(e as Error).message || String(e)}`)
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('routes.get', async (input) => getRoutes(orca, input?.workspaceId))
  orca.panels.handle('dev.start', async (input) => startDev(orca, input?.workspaceId))
}
