// Worker side: the Jira ticket Orca has linked to each worktree, and that ticket's status. The
// plugin API has neither, so both come from Orca's CLI: `orca worktree list --json` (links) and
// `orca jira issue <key> --json` (status, through Orca's own Jira connection; no extra sign-in).
import { findCli, runCli, worktreeRows, workspaceIdOf, type WorktreeRow } from './orcacli'
import type { JiraInfo, JiraStatus } from './protocol'

const LINKS_TTL_MS = 5 * 60_000
/** Ticket status changes slowly; it is also read again when the worktree's agent finishes. */
export const STATUS_TTL_MS = 15 * 60_000

type Link = { key: string; title: string; url: string }

/** Workspace id (as workspace.list names it) -> its linked Jira ticket, from Orca's worktree list. */
export function linksFromWorktrees(rows: readonly WorktreeRow[]): Map<string, Link> {
  const out = new Map<string, Link>()
  for (const row of rows) {
    const id = workspaceIdOf(row)
    const item = row.linkedItems?.find((i) => i.provider === 'jira' && (i.identifier || i.jiraIdentifier) && i.url)
    if (!id || !item) continue
    out.set(id, { key: (item.identifier || item.jiraIdentifier)!, title: item.title ?? '', url: item.url! })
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

const statusCache = new Map<string, { at: number; status: JiraStatus | null }>()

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
  const linked = await worktreeRows(path, stale.size ? 0 : LINKS_TTL_MS)
    .then(linksFromWorktrees)
    .catch(() => new Map<string, Link>())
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
