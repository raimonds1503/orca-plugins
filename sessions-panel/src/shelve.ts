// Sorts tasks onto the shelves. Pure: the panel passes the clock.
import { FOREVER, type SentBack, type Task, type Snoozes } from './protocol'

/** A main thread or bot counts as active for a day after you last touched it. */
export const RECENT_MS = 24 * 60 * 60_000

/** How long a workspace stays on the Working shelf after its agent stops (so a quick restart doesn't flicker). */
export const LINGER_MS = 10_000

/** Per workspace: working now, or when the panel saw its agent stop. */
export type WorkTracker = Record<string, { working: boolean; stoppedAt?: number }>

/** Folds a fresh list into the tracker: a working -> not-working change stamps `stoppedAt`. */
export function trackWorking(prev: WorkTracker, tasks: readonly Task[], now: number): WorkTracker {
  const next: WorkTracker = {}
  for (const s of tasks) {
    const before = prev[s.id]
    if (s.state === 'working') next[s.id] = { working: true }
    else if (before?.working) next[s.id] = { working: false, stoppedAt: now }
    else if (before?.stoppedAt !== undefined && now - before.stoppedAt < LINGER_MS) next[s.id] = before
  }
  return next
}

export type Shelves = {
  active: Task[]
  working: Task[]
  snoozed: (Task & { wakeAt: number })[]
  /** Main threads that are quiet (or were sent back): their own collapsed section. */
  mains: Task[]
  /** The next time a shelf changes on its own (a wake or a linger ending), or null. */
  nextChangeAt: number | null
}

const byActivity = (a: Task, b: Task) =>
  (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0) || a.name.localeCompare(b.name)

/** What a task asks of you: 'needs' (an agent waits on you), 'done' (unread output), or null. */
export function attention(t: Pick<Task, 'state' | 'unread'>): 'needs' | 'done' | null {
  if (t.state === 'permission') return 'needs'
  if (t.state !== 'working' && t.unread) return 'done'
  return null
}

const rank = (t: Task) => ({ needs: 0, done: 1 })[attention(t) ?? 'needs'] + (attention(t) ? 0 : 2)
/** Active order: needs you, then unread, then everything else; newest activity first in each. */
const byAttention = (a: Task, b: Task) => rank(a) - rank(b) || byActivity(a, b)

/**
 * Worktrees: Snoozed, else Working, else Active. Main threads: Snoozed, else Working, else Active
 * when they want you or were touched in the last day (unless sent back since their last activity),
 * else Main threads. Bots: Snoozed, else Active only while they want you (and were not dismissed
 * since), else hidden.
 */
export function shelve(
  tasks: readonly Task[],
  snoozes: Snoozes,
  tracker: WorkTracker,
  now: number,
  sentBack: SentBack = {}
): Shelves {
  const active: Task[] = []
  const working: Task[] = []
  const snoozed: (Task & { wakeAt: number })[] = []
  const mains: Task[] = []
  let nextChangeAt: number | null = null
  const soon = (t: number) => {
    if (t > now && (nextChangeAt === null || t < nextChangeAt)) nextChangeAt = t
  }
  for (const s of tasks) {
    const wakeAt = snoozes[s.id]
    if (typeof wakeAt === 'number' && wakeAt > now) {
      snoozed.push({ ...s, wakeAt })
      if (wakeAt < FOREVER) soon(wakeAt)
      continue
    }
    const last = s.lastActivityAt ?? 0
    const back = sentBack[s.id]
    const isSentBack = back !== undefined && last <= back
    if (s.kind === 'bot') {
      if (attention(s) && !isSentBack) active.push(s)
      continue
    }
    const stoppedAt = tracker[s.id]?.stoppedAt
    const lingering = stoppedAt !== undefined && now - stoppedAt < LINGER_MS
    if (s.state === 'working' || lingering) {
      working.push(s)
      if (lingering && s.state !== 'working') soon(stoppedAt + LINGER_MS)
      continue
    }
    if (s.kind === 'worktree') {
      active.push(s)
      continue
    }
    const recent = last > 0 && now - last < RECENT_MS
    if (!isSentBack && (attention(s) || recent)) {
      active.push(s)
      if (recent && !attention(s)) soon(last + RECENT_MS)
    } else {
      mains.push(s)
    }
  }
  active.sort(byAttention)
  working.sort(byActivity)
  mains.sort(byActivity)
  snoozed.sort((a, b) => a.wakeAt - b.wakeAt || a.name.localeCompare(b.name))
  return { active, working, snoozed, mains, nextChangeAt }
}

export type Pill = { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }

/** The status pill a row shows, T3 Code style: Working, Needs you, or Done for unread output. */
export function statusPill(s: Pick<Task, 'state' | 'unread'>): Pill | null {
  switch (s.state) {
    case 'working':
      return { label: 'Working', tone: 'accent' }
    case 'permission':
      return { label: 'Needs you', tone: 'warning' }
    default:
      // A finished CLI agent leaves the workspace `inactive` or `active` with unread output, not `done`.
      return s.unread ? { label: 'Done', tone: 'success' } : null
  }
}
