// Worker side: the Jira ticket Orca has linked to each worktree, and that ticket's status. The
// plugin API has neither, so both come from Orca's CLI: `orca worktree list --json` (links) and
// `orca jira issue <key> --json` (status, through Orca's own Jira connection; no extra sign-in).
import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'
import type { JiraInfo, JiraStatus } from './protocol'

const HOME = process.env.HOME ?? ''
const ORCA_CLIS = ['/Applications/Orca.app/Contents/Resources/bin/orca', join(HOME, 'Applications/Orca.app/Contents/Resources/bin/orca')]
const LINKS_TTL_MS = 5 * 60_000
/** Ticket status changes slowly; it is also read again when the worktree's agent finishes. */
export const STATUS_TTL_MS = 15 * 60_000

type Link = { key: string; title: string; url: string }

let cli: string | null | undefined
async function findCli(): Promise<string | null> {
  if (cli !== undefined) return cli
  for (const path of [process.env.ORCA_CLI_COMMAND, ...ORCA_CLIS].filter((p): p is string => !!p)) {
    try {
      await access(path, constants.X_OK)
      return (cli = path)
    } catch {
      /* next */
    }
  }
  return (cli = null)
}

function runCli(path: string, args: string[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(path, [...args, '--json'], { env: process.env, timeout: 20_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error && !String(stdout).trim()) return reject(error)
      try {
        const data = JSON.parse(String(stdout)) as { ok?: boolean; result?: unknown; error?: { message?: string } }
        if (data.ok === false) reject(new Error(data.error?.message ?? 'orca CLI failed'))
        else resolve(data.result)
      } catch (e) {
        reject(e)
      }
    })
  })
}

type WorktreeRow = {
  identity?: { key?: string }
  linkedItems?: { provider?: string; type?: string; identifier?: string; jiraIdentifier?: string; title?: string; url?: string }[]
}

/** Workspace id (as workspace.list names it) -> its linked Jira ticket, from Orca's worktree list. */
export function linksFromWorktrees(rows: readonly WorktreeRow[]): Map<string, Link> {
  const out = new Map<string, Link>()
  for (const row of rows) {
    const key = row.identity?.key
    const item = row.linkedItems?.find((i) => i.provider === 'jira' && (i.identifier || i.jiraIdentifier) && i.url)
    if (!key || !item) continue
    out.set(`identity:${key}`, { key: (item.identifier || item.jiraIdentifier)!, title: item.title ?? '', url: item.url! })
  }
  return out
}

/** Reads `status` from `orca jira issue --json`. */
export function statusFromIssue(issue: unknown): JiraStatus | null {
  const s = (issue as { status?: { name?: unknown; categoryKey?: unknown } } | null)?.status
  if (!s || typeof s.name !== 'string') return null
  const category = s.categoryKey === 'done' ? 'done' : s.categoryKey === 'new' ? 'todo' : 'progress'
  return { name: s.name, category }
}

let linksCache: { at: number; links: Map<string, Link> } | null = null
const statusCache = new Map<string, { at: number; status: JiraStatus | null }>()

async function links(path: string): Promise<Map<string, Link>> {
  if (linksCache && Date.now() - linksCache.at < LINKS_TTL_MS) return linksCache.links
  const result = (await runCli(path, ['worktree', 'list'])) as { worktrees?: WorktreeRow[] }
  linksCache = { at: Date.now(), links: linksFromWorktrees(result.worktrees ?? []) }
  return linksCache.links
}

async function status(path: string, key: string, force: boolean): Promise<JiraStatus | null> {
  const hit = statusCache.get(key)
  if (hit && !force && Date.now() - hit.at < STATUS_TTL_MS) return hit.status
  let value: JiraStatus | null = null
  try {
    value = statusFromIssue(await runCli(path, ['jira', 'issue', key]))
  } catch {
    value = hit?.status ?? null
  }
  statusCache.set(key, { at: Date.now(), status: value })
  return value
}

/** Linked ticket and status per workspace id; `stale` ids read their status again. Empty without the CLI. */
export async function workspacesJira(ids: readonly string[], stale: ReadonlySet<string> = new Set()): Promise<Record<string, JiraInfo>> {
  const path = await findCli()
  if (!path) return {}
  if (stale.size && linksCache) linksCache = { ...linksCache, at: 0 }
  const linked = await links(path).catch(() => new Map<string, Link>())
  const out: Record<string, JiraInfo> = {}
  await Promise.all(
    ids.map(async (id) => {
      const link = linked.get(id)
      if (!link) return
      out[id] = { ...link, status: await status(path, link.key, stale.has(id)) }
    })
  )
  return out
}
