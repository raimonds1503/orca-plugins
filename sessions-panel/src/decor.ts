// Worker-side extras Orca's API does not give: each project's icon (its repo favicon) and the
// GitHub pull request for each task's branch (through the `gh` CLI).
import { execFile } from 'node:child_process'
import { access, constants, readdir, readFile, stat } from 'node:fs/promises'
import { delimiter, extname, join } from 'node:path'
import type { PrChecks, PrInfo, PrReview, PrState } from './protocol'

// ---- Project icons --------------------------------------------------------------------------

/** App icons (home-screen, PWA, Next.js `icon`), searched in every app before any favicon. */
const APP_ICON_PATHS = [
  'public/apple-touch-icon.png', 'public/icon-192.png', 'public/android-chrome-192x192.png',
  'app/apple-icon.png', 'src/app/apple-icon.png', 'app/icon.svg', 'app/icon.png', 'src/app/icon.svg', 'src/app/icon.png'
]
/** Where web projects keep a favicon, best first, relative to the repo or to an app in `apps/`. */
const ICON_PATHS = [
  'public/favicon.svg', 'public/favicon.png', 'public/icon.png', 'public/favicon.ico',
  'app/icon.svg', 'app/icon.png', 'app/favicon.ico',
  'src/app/icon.svg', 'src/app/icon.png', 'src/app/favicon.ico',
  'static/favicon.svg', 'static/favicon.png', 'static/favicon.ico',
  'favicon.svg', 'favicon.png', 'favicon.ico'
]
/** Apps whose name suggests the main site go first. */
const MAIN_APPS = ['web', 'site', 'www', 'frontend', 'storefront', 'app', 'landing']
const MIME: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }
const MAX_ICON_BYTES = 200 * 1024
/** create-next-app's stock favicon.ico: says nothing about the project, so a letter tile wins. */
const STOCK_ICON_BYTES = new Set([25931])

async function isFile(path: string): Promise<boolean> {
  try {
    const s = await stat(path)
    return s.isFile() && s.size > 0 && s.size <= MAX_ICON_BYTES
  } catch {
    return false
  }
}

async function appDirs(root: string): Promise<string[]> {
  try {
    const names = (await readdir(join(root, 'apps'))).filter((n) => !n.startsWith('.'))
    const rank = (n: string) => {
      const i = MAIN_APPS.indexOf(n)
      return i === -1 ? MAIN_APPS.length : i
    }
    return names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((n) => join(root, 'apps', n))
  } catch {
    return []
  }
}

/** The repo's best icon as a data URL, or null. */
export async function findIcon(root: string): Promise<string | null> {
  const bases = [root, ...(await appDirs(root))]
  for (const rel of [...APP_ICON_PATHS, ...ICON_PATHS]) {
    for (const base of bases) {
      const path = join(base, rel)
      if (!(await isFile(path))) continue
      const mime = MIME[extname(path).toLowerCase()]
      if (!mime) continue
      const bytes = await readFile(path)
      if (STOCK_ICON_BYTES.has(bytes.length)) continue
      return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
    }
  }
  return null
}

// ---- Pull requests --------------------------------------------------------------------------

type GhPr = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  isDraft: boolean
  headRefName: string
  updatedAt: string
  reviewDecision: string | null
  statusCheckRollup: { status?: string; conclusion?: string; state?: string }[] | null
}

const FAILED = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const PENDING = new Set(['PENDING', 'QUEUED', 'IN_PROGRESS', 'WAITING', 'REQUESTED', 'EXPECTED'])

export function rollupChecks(rollup: GhPr['statusCheckRollup']): PrChecks {
  if (!rollup || rollup.length === 0) return null
  let pending = false
  for (const c of rollup) {
    const result = (c.conclusion || c.state || '').toUpperCase()
    const status = (c.status || '').toUpperCase()
    if (FAILED.has(result)) return 'failing'
    if (PENDING.has(status) || PENDING.has(result) || (status && status !== 'COMPLETED')) pending = true
  }
  return pending ? 'pending' : 'passing'
}

export function toPrInfo(pr: GhPr): PrInfo {
  const state: PrState = pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : pr.isDraft ? 'draft' : 'open'
  const review: PrReview =
    pr.reviewDecision === 'APPROVED' ? 'approved' : pr.reviewDecision === 'CHANGES_REQUESTED' ? 'changes' : null
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state,
    checks: state === 'open' || state === 'draft' ? rollupChecks(pr.statusCheckRollup) : null,
    review
  }
}

/** Branch -> the PR to show: an open (or draft) one first, then the most recently updated. */
export function prsByBranch(prs: readonly GhPr[]): Map<string, PrInfo> {
  const best = new Map<string, GhPr>()
  const live = (p: GhPr) => (p.state === 'OPEN' ? 1 : 0)
  for (const pr of prs) {
    const cur = best.get(pr.headRefName)
    if (!cur || live(pr) > live(cur) || (live(pr) === live(cur) && pr.updatedAt > cur.updatedAt)) best.set(pr.headRefName, pr)
  }
  return new Map([...best].map(([branch, pr]) => [branch, toPrInfo(pr)]))
}

const GH_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
let ghPath: string | null | undefined

/** Orca's worker may start without the login shell's PATH, so gh is looked for in the usual places too. */
async function findGh(): Promise<string | null> {
  if (ghPath !== undefined) return ghPath
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...GH_DIRS]
  for (const dir of dirs) {
    try {
      await access(join(dir, 'gh'), constants.X_OK)
      return (ghPath = join(dir, 'gh'))
    } catch {
      /* next */
    }
  }
  return (ghPath = null)
}

function run(file: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const PATH = [process.env.PATH ?? '', ...GH_DIRS].filter(Boolean).join(delimiter)
    execFile(file, args, { cwd, env: { ...process.env, PATH }, timeout: 20_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(String(stderr).trim().split('\n').pop() || error.message))
      else resolve(String(stdout))
    })
  })
}

const FALLBACK_DEFAULT_BRANCHES = new Set(['main', 'master'])
const defaultBranches = new Map<string, Promise<ReadonlySet<string>>>()

export function defaultBranchFromRef(ref: string): string | null {
  const name = ref.trim().replace(/^refs\/remotes\//, '').replace(/^[^/]+\//, '')
  return name || null
}

export function repoDefaultBranches(root: string): Promise<ReadonlySet<string>> {
  let hit = defaultBranches.get(root)
  if (!hit) {
    hit = run('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], root)
      .then((ref) => {
        const name = defaultBranchFromRef(ref)
        return name ? new Set([name]) : FALLBACK_DEFAULT_BRANCHES
      })
      .catch(() => FALLBACK_DEFAULT_BRANCHES)
    defaultBranches.set(root, hit)
  }
  return hit
}

const PR_FIELDS = 'number,title,url,state,isDraft,headRefName,updatedAt,reviewDecision,statusCheckRollup'
/**
 * PRs appear or change when an agent finishes (or you push), and the panel asks for a fresh read
 * then, so a repo's PRs are kept for 30 minutes; only while a PR's CI checks run, for 2.
 */
export const PR_TTL_MS = 30 * 60_000
export const PR_PENDING_TTL_MS = 2 * 60_000
const prCache = new Map<string, { at: number; prs: Map<string, PrInfo> }>()

/** How long a repo's cached PRs stay good: short while any open PR's checks are still running. */
export function prTtl(prs: ReadonlyMap<string, PrInfo>): number {
  for (const pr of prs.values()) if (pr.checks === 'pending') return PR_PENDING_TTL_MS
  return PR_TTL_MS
}

export type PrCacheSnapshot = Record<string, { at: number; prs: Record<string, PrInfo> }>

/** The cache as plain JSON, for the worker to keep in storage across restarts. */
export function prCacheSnapshot(): PrCacheSnapshot {
  const out: PrCacheSnapshot = {}
  for (const [root, { at, prs }] of prCache) out[root] = { at, prs: Object.fromEntries(prs) }
  return out
}

/** Loads a stored snapshot into an empty cache (after the worker restarted). */
export function primePrCache(snapshot: unknown): void {
  if (prCache.size || !snapshot || typeof snapshot !== 'object') return
  for (const [root, entry] of Object.entries(snapshot as PrCacheSnapshot)) {
    if (entry && typeof entry.at === 'number' && entry.prs && typeof entry.prs === 'object') {
      prCache.set(root, { at: entry.at, prs: new Map(Object.entries(entry.prs)) })
    }
  }
}
const inFlight = new Map<string, Promise<Map<string, PrInfo>>>()

/** One repo's PRs by branch, cached (see PR_TTL_MS). Throws when gh is missing or fails. */
export async function repoPrs(root: string, force = false): Promise<Map<string, PrInfo>> {
  const hit = prCache.get(root)
  if (hit && !force && Date.now() - hit.at < prTtl(hit.prs)) return hit.prs
  const running = inFlight.get(root)
  if (running) return running
  const task = (async () => {
    const gh = await findGh()
    if (!gh) throw new Error('gh (GitHub CLI) was not found; install it and run gh auth login to see PRs.')
    const out = await run(gh, ['pr', 'list', '--state', 'all', '--limit', '60', '--json', PR_FIELDS], root)
    const prs = prsByBranch(JSON.parse(out) as GhPr[])
    prCache.set(root, { at: Date.now(), prs })
    return prs
  })()
  inFlight.set(root, task)
  try {
    return await task
  } finally {
    inFlight.delete(root)
  }
}

// ---- Project groups -------------------------------------------------------------------------

/** Orca's plugin API has no project groups, so the worker asks Orca's own CLI (`orca repo list`). */
const ORCA_CLIS = ['/Applications/Orca.app/Contents/Resources/bin/orca', join(process.env.HOME ?? '', 'Applications/Orca.app/Contents/Resources/bin/orca')]
const GROUP_TTL_MS = 5 * 60_000
let groupCache: { at: number; groups: Map<string, string | null> } | null = null

async function findOrcaCli(): Promise<string | null> {
  for (const path of [process.env.ORCA_CLI_COMMAND, ...ORCA_CLIS].filter((p): p is string => !!p)) {
    try {
      await access(path, constants.X_OK)
      return path
    } catch {
      /* next */
    }
  }
  return null
}

/** Repo id (what workspace.list calls `projectId`) -> its sidebar group id, or null when ungrouped. */
export async function repoGroups(): Promise<Map<string, string | null>> {
  if (groupCache && Date.now() - groupCache.at < GROUP_TTL_MS) return groupCache.groups
  const cli = await findOrcaCli()
  if (!cli) return new Map()
  const out = await run(cli, ['repo', 'list', '--json'], process.env.HOME ?? '/')
  const repos = (JSON.parse(out) as { result?: { repos?: { id: string; projectGroupId?: string | null }[] } }).result?.repos ?? []
  const groups = new Map(repos.map((r) => [r.id, r.projectGroupId ?? null]))
  groupCache = { at: Date.now(), groups }
  return groups
}
