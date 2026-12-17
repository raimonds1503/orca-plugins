import { assert, test } from 'orca/testing'
import { FOREVER, type Task, type TaskKind } from './protocol'
import { LINGER_MS, RECENT_MS, shelve, statusPill, trackWorking } from './shelve'

const s = (id: string, state: Task['state'], lastActivityAt: number | null = null, unread = false): Task => ({
  id, kind: 'worktree', name: id, project: 'p', projectId: 'p', branch: id, state, unread, lastActivityAt
})

test('active is newest first; working and snoozed are split out', () => {
  const list = [s('a', 'done', 10), s('b', 'working', 50), s('c', 'permission', 30), s('d', 'inactive', 40)]
  const out = shelve(list, { d: 2000 }, {}, 1000)
  assert.deepEqual(out.active.map((x) => x.id), ['c', 'a'])
  assert.deepEqual(out.working.map((x) => x.id), ['b'])
  assert.deepEqual(out.snoozed.map((x) => [x.id, x.wakeAt]), [['d', 2000]])
  assert.equal(out.nextChangeAt, 2000)
})

test('an expired snooze is back on Active (computed, no timer needed)', () => {
  const out = shelve([s('a', 'done', 1)], { a: 500 }, {}, 1000)
  assert.deepEqual(out.active.map((x) => x.id), ['a'])
  assert.equal(out.nextChangeAt, null)
})

test('a stopped agent lingers on Working for a minute, then returns to Active', () => {
  let t = trackWorking({}, [s('a', 'working')], 0)
  t = trackWorking(t, [s('a', 'done')], 1000)
  assert.deepEqual(t.a, { working: false, stoppedAt: 1000 })
  const during = shelve([s('a', 'done')], {}, t, 1000 + LINGER_MS - 1)
  assert.deepEqual(during.working.map((x) => x.id), ['a'])
  assert.equal(during.nextChangeAt, 1000 + LINGER_MS)
  const after = shelve([s('a', 'done')], {}, t, 1000 + LINGER_MS)
  assert.deepEqual(after.active.map((x) => x.id), ['a'])
  // A later refresh keeps the stamp while lingering, then drops it.
  assert.deepEqual(trackWorking(t, [s('a', 'done')], 2000).a, { working: false, stoppedAt: 1000 })
  assert.equal(trackWorking(t, [s('a', 'done')], 1000 + LINGER_MS).a, undefined)
})

test('an agent already done when the panel opens does not linger', () => {
  const t = trackWorking({}, [s('a', 'done')], 0)
  assert.deepEqual(t, {})
})

test('Active puts needs-you first, then unread, then the rest', () => {
  const list = [s('quiet', 'inactive', 90), s('read', 'done', 80), s('unread', 'inactive', 10, true), s('needs', 'permission', 5)]
  assert.deepEqual(shelve(list, {}, {}, 1000).active.map((x) => x.id), ['needs', 'unread', 'quiet', 'read'])
})

test('status pills', () => {
  assert.deepEqual(statusPill(s('x', 'permission')), { label: 'Needs you', tone: 'warning' })
  assert.deepEqual(statusPill(s('x', 'done', null, true)), { label: 'Done', tone: 'success' })
  assert.equal(statusPill(s('x', 'done')), null)
  assert.equal(statusPill(s('x', 'active')), null)
  assert.deepEqual(statusPill(s('x', 'working')), { label: 'Working', tone: 'accent' })
  assert.equal(statusPill(s('x', 'inactive')), null)
  assert.deepEqual(statusPill(s('x', 'inactive', null, true)), { label: 'Done', tone: 'success' })
  assert.deepEqual(statusPill(s('x', 'active', null, true)), { label: 'Done', tone: 'success' })
  assert.equal(statusPill(s('x', null)), null)
})

test('a forever snooze stays snoozed and sets no timer', () => {
  const out = shelve([s('a', 'done', 1)], { a: FOREVER }, {}, 1000)
  assert.deepEqual(out.snoozed.map((x) => x.id), ['a'])
  assert.equal(out.nextChangeAt, null)
})

const k = (kind: TaskKind, id: string, state: Task['state'], last: number | null, unread = false): Task => ({ ...s(id, state, last, unread), kind })

test('main threads: attention or touched today on Active, else Main threads; bots only when they want you', () => {
  const now = 10 * RECENT_MS
  const out = shelve(
    [
      k('main', 'main-unread', 'inactive', now - 2 * RECENT_MS, true),
      k('main', 'main-today', 'inactive', now - 60_000),
      k('main', 'main-old', 'inactive', now - 2 * RECENT_MS),
      k('bot', 'bot-needs', 'permission', now - 3 * RECENT_MS),
      k('bot', 'bot-old', 'inactive', now - 5 * RECENT_MS),
      k('bot', 'bot-busy', 'working', now - 1000),
      s('wt-old', 'inactive', now - 30 * RECENT_MS)
    ],
    {},
    {},
    now
  )
  assert.deepEqual(out.active.map((x) => x.id).sort(), ['bot-needs', 'main-today', 'main-unread', 'wt-old'])
  assert.deepEqual(out.mains.map((x) => x.id), ['main-old'])
  assert.ok(!JSON.stringify(out).includes('bot-old'), 'a quiet bot is hidden')
  assert.ok(!JSON.stringify(out).includes('bot-busy'), 'a working bot is hidden')
  assert.deepEqual(out.working.map((x) => x.id), [])
  assert.equal(out.nextChangeAt, now - 60_000 + RECENT_MS, 'main-today leaves Active a day after its activity')
})

test('sent back: stays home until new activity; working still shows on Working', () => {
  const now = 10 * RECENT_MS
  const t = k('main', 'm', 'inactive', now - 60_000, true)
  const back = { m: now - 30_000 }
  assert.deepEqual(shelve([t], {}, {}, now, back).mains.map((x) => x.id), ['m'])
  const later = { ...t, lastActivityAt: now - 10_000 }
  assert.deepEqual(shelve([later], {}, {}, now, back).active.map((x) => x.id), ['m'], 'new activity brings it back')
  assert.deepEqual(shelve([{ ...t, state: 'working' }], {}, {}, now, back).working.map((x) => x.id), ['m'])
})

test('a dismissed bot stays hidden until new activity; a snoozed bot shows on Snoozed', () => {
  const now = 10 * RECENT_MS
  const bot = k('bot', 'b', 'inactive', now - 60_000, true)
  assert.deepEqual(shelve([bot], {}, {}, now).active.map((x) => x.id), ['b'])
  assert.ok(!JSON.stringify(shelve([bot], {}, {}, now, { b: now - 30_000 })).includes('"b"'))
  assert.deepEqual(shelve([{ ...bot, lastActivityAt: now - 1000 }], {}, {}, now, { b: now - 30_000 }).active.map((x) => x.id), ['b'])
  assert.deepEqual(shelve([bot], { b: now + 60_000 }, {}, now).snoozed.map((x) => x.id), ['b'])
})
