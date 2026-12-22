import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'

const HOME = process.env.HOME ?? ''
const ORCA_CLIS = ['/Applications/Orca.app/Contents/Resources/bin/orca', join(HOME, 'Applications/Orca.app/Contents/Resources/bin/orca')]

export type WorktreeRow = {
  identity?: { key?: string }
  workspaceStatus?: string
  comment?: string
  linkedItems?: { provider?: string; type?: string; identifier?: string; jiraIdentifier?: string; title?: string; url?: string }[]
}

let cli: string | null | undefined
export async function findCli(): Promise<string | null> {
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

export function runCli(path: string, args: string[]): Promise<unknown> {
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

export const workspaceIdOf = (row: WorktreeRow): string | null => (row.identity?.key ? `identity:${row.identity.key}` : null)

let rowsCache: { at: number; rows: WorktreeRow[] } | null = null
let pending: Promise<WorktreeRow[]> | null = null

export async function worktreeRows(path: string, maxAgeMs: number): Promise<WorktreeRow[]> {
  if (rowsCache && Date.now() - rowsCache.at < maxAgeMs) return rowsCache.rows
  pending ??= runCli(path, ['worktree', 'list'])
    .then((result) => {
      const rows = (result as { worktrees?: WorktreeRow[] } | null)?.worktrees ?? []
      rowsCache = { at: Date.now(), rows }
      return rows
    })
    .finally(() => {
      pending = null
    })
  return pending
}

export function forgetWorktreeRows(): void {
  rowsCache = null
}
