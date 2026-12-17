// Worker side: each workspace's local git state (uncommitted files, commits not pushed, commits
// behind its upstream as of the last fetch). Local only: no fetch, no network, and git runs with
// GIT_OPTIONAL_LOCKS=0 so it never takes the index lock from your own git commands or an agent's.
import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import type { GitState } from './protocol'

/** Reads `git status --porcelain=v2 --branch`: changed entries, and ahead/behind when there is an upstream. */
export function parseStatus(stdout: string): { dirty: number; upstream: boolean; ahead: number; behind: number } {
  let dirty = 0
  let upstream = false
  let ahead = 0
  let behind = 0
  for (const line of stdout.split('\n')) {
    if (!line) continue
    if (line.startsWith('# branch.upstream ')) upstream = true
    else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(line)
      if (m) {
        ahead = Number(m[1])
        behind = Number(m[2])
      }
    } else if (!line.startsWith('#')) dirty++
  }
  return { dirty, upstream, ahead, behind }
}

type Ran = { stdout: string; failed: boolean }
function run(file: string, args: string[]): Promise<Ran> {
  return new Promise((resolve) => {
    const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' }
    execFile(file, args, { env, timeout: 10_000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      resolve({ stdout: String(stdout), failed: !!error })
    )
  })
}

let gitBin: string | undefined
async function findGit(): Promise<string> {
  if (gitBin) return gitBin
  for (const dir of [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), '/usr/bin', '/opt/homebrew/bin', '/usr/local/bin']) {
    try {
      await access(join(dir, 'git'), constants.X_OK)
      return (gitBin = join(dir, 'git'))
    } catch {
      /* next */
    }
  }
  return (gitBin = 'git')
}

/** One workspace's git state, or null when its folder is not a git checkout. */
export async function readGitState(path: string): Promise<GitState | null> {
  const git = await findGit()
  const status = await run(git, ['-C', path, 'status', '--porcelain=v2', '--branch'])
  if (status.failed) return null
  const s = parseStatus(status.stdout)
  let unpushed = s.ahead
  if (!s.upstream) {
    // Never pushed: count only commits no remote has, so a fresh worktree shows nothing.
    const count = await run(git, ['-C', path, 'rev-list', '--count', 'HEAD', '--not', '--remotes'])
    unpushed = count.failed ? 0 : Number(count.stdout.trim()) || 0
  }
  return { dirty: s.dirty, unpushed, behind: s.upstream ? s.behind : 0, upstream: s.upstream }
}

const TTL_MS = 30_000
const cache = new Map<string, { at: number; state: GitState | null }>()

/** Git state per workspace id, six at a time, cached 30 s; `stale` ids are read again. */
export async function workspacesGit(
  workspaces: readonly { id: string; path: string }[],
  stale: ReadonlySet<string> = new Set()
): Promise<Record<string, GitState>> {
  const out: Record<string, GitState> = {}
  const queue = [...workspaces]
  const worker = async () => {
    for (let ws = queue.shift(); ws; ws = queue.shift()) {
      const hit = cache.get(ws.path)
      let state: GitState | null
      if (hit && !stale.has(ws.id) && Date.now() - hit.at < TTL_MS) state = hit.state
      else {
        state = await readGitState(ws.path)
        cache.set(ws.path, { at: Date.now(), state })
      }
      if (state) out[ws.id] = state
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return out
}
