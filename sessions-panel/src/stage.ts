import { execFile } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findCli, forgetWorktreeRows, runCli, worktreeRows, workspaceIdOf, type WorktreeRow } from './orcacli'
import { DEFAULT_STATUSES, type StageChange, type StageDef, type TaskStage } from './protocol'

export const DEFAULT_STATUS = 'in-progress'
const STAGE_TTL_MS = 60_000
const ORCA_DATA = join(process.env.HOME ?? '', 'Library/Application Support/orca')


export function statusesFromUi(ui: unknown): StageDef[] {
  const list = (ui as { workspaceStatuses?: unknown } | null)?.workspaceStatuses
  if (!Array.isArray(list)) return DEFAULT_STATUSES
  const text = (value: unknown, fallback: string) => (typeof value === 'string' && value ? value : fallback)
  const out = list.flatMap((s: { id?: unknown; label?: unknown; color?: unknown; icon?: unknown }) =>
    typeof s?.id === 'string' && s.id ? [{ id: s.id, label: text(s.label, s.id), color: text(s.color, 'neutral'), icon: text(s.icon, 'circle') }] : []
  )
  return out.length ? out : DEFAULT_STATUSES
}

function sqlite(uri: string, sql: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/sqlite3', ['-readonly', uri, sql], { timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      error ? reject(error) : resolve(String(stdout))
    )
  })
}

export function sqliteUris(db: string, hasWal: boolean): string[] {
  return hasWal ? [`file:${db}?mode=ro`, `file:${db}?immutable=1`] : [`file:${db}?immutable=1`, `file:${db}?mode=ro`]
}

async function sqliteRead(db: string, sql: string): Promise<string> {
  const hasWal = await access(`${db}-wal`).then(
    () => true,
    () => false
  )
  let lastError: unknown = null
  for (const uri of sqliteUris(db, hasWal)) {
    try {
      return await sqlite(uri, sql)
    } catch (e) {
      lastError = e
    }
  }
  throw lastError
}

let statusesCache: { at: number; statuses: StageDef[] } | null = null

export async function orcaStatuses(): Promise<StageDef[]> {
  if (statusesCache && Date.now() - statusesCache.at < STAGE_TTL_MS) return statusesCache.statuses
  let statuses = DEFAULT_STATUSES
  try {
    const index = JSON.parse(new TextDecoder().decode(await readFile(join(ORCA_DATA, 'orca-profile-index.json')))) as { activeProfileId?: string }
    const profile = (index.activeProfileId ?? 'local-default').replace(/[^\w.-]/g, '')
    const payload = await sqliteRead(join(ORCA_DATA, 'profiles', profile, 'profile-state.db'), "select payload from profile_state_documents where domain = 'ui'")
    statuses = statusesFromUi(JSON.parse(payload))
  } catch {
    statuses = statusesCache?.statuses ?? DEFAULT_STATUSES
  }
  statusesCache = { at: Date.now(), statuses }
  return statuses
}

export function stagesFromWorktrees(rows: readonly WorktreeRow[]): Record<string, TaskStage> {
  const out: Record<string, TaskStage> = {}
  for (const row of rows) {
    const id = workspaceIdOf(row)
    if (id) out[id] = { status: row.workspaceStatus || DEFAULT_STATUS, comment: row.comment ?? '' }
  }
  return out
}

export async function workspacesStages(): Promise<Record<string, TaskStage>> {
  const path = await findCli()
  if (!path) return {}
  return stagesFromWorktrees(await worktreeRows(path, STAGE_TTL_MS).catch(() => []))
}

export function stageArgs(workspaceId: string, change: StageChange): string[] {
  const args = ['worktree', 'set', '--worktree', workspaceId]
  if (change.status !== undefined) args.push('--workspace-status', change.status)
  if (change.comment !== undefined) args.push(`--comment=${change.comment}`)
  return args
}

export async function setStage(workspaceId: string, change: StageChange): Promise<void> {
  const path = await findCli()
  if (!path) throw new Error("Orca's command line tool was not found.")
  await runCli(path, stageArgs(workspaceId, change))
  forgetWorktreeRows()
}
