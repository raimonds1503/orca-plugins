// Runs src/worker.ts's activate(orca) over a mock host.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { projectList, workspaceList } from './fixtures'
import * as main from './worker'

const HOUR = 3_600_000

test('lists worktrees, main threads and bots, not hidden projects; with status', async () => {
  const now = Date.now()
  const host = mockHost({
    results: {
      'workspace.list': workspaceList(now),
      'project.list': projectList,
      'workspace.readContext': { workspaceId: 'w-api', branch: 'feat/api-pagination', displayName: 'api-pagination', terminals: [] }
    }
  })
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('tasks.list')
  assert.equal(answer.currentId, 'w-api')
  assert.deepEqual(answer.tasks.map((s) => s.id), ['w-auth', 'w-docs', 'w-api', 'w-main', 'w-old', 'f-notes'])
  const kinds = Object.fromEntries(answer.tasks.map((s) => [s.id, s.kind]))
  assert.equal(kinds['w-auth'], 'worktree')
  assert.equal(kinds['w-main'], 'main', 'the worktree in the project folder is its main thread')
  assert.equal(kinds['f-notes'], 'bot', 'a folder with no project is a bot')
  const auth = answer.tasks[0]!
  assert.equal(auth.state, 'permission')
  assert.equal(auth.unread, true)
  assert.equal(auth.project, 'webshop')
  // The status bar reads the list too; every read asks for agent status.
  assert.ok(host.callsOf('workspace.list').every((c) => JSON.stringify(c) === JSON.stringify({ includeStatus: true })))
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('drops snoozes of removed workspaces and ones that woke', async () => {
  const now = Date.now()
  const host = mockHost({
    results: { 'workspace.list': workspaceList(now), 'project.list': projectList },
    storage: { snoozes: { 'w-old': now + HOUR, gone: now + HOUR, 'w-main': now - 1000 } }
  })
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('tasks.list')
  assert.deepEqual(Object.keys(answer.snoozes), ['w-old'])
  assert.deepEqual(Object.keys(host.data().storage.snoozes as object), ['w-old'])
  await worker.deactivate()
})

test('keeps snoozes when the list is truncated', async () => {
  const now = Date.now()
  const host = mockHost({
    results: { 'workspace.list': { ...workspaceList(now), truncated: true }, 'project.list': projectList },
    storage: { snoozes: { gone: now + HOUR } }
  })
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('tasks.list')
  assert.deepEqual(Object.keys(answer.snoozes), ['gone'])
  await worker.deactivate()
})

test('snooze.set and snooze.clear write plugin storage', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  const until = Date.now() + HOUR
  assert.deepEqual(await worker.request('snooze.set', { workspaceId: 'w1', until }), { w1: until })
  assert.deepEqual(host.data().storage.snoozes, { w1: until })
  await assert.rejects(worker.request('snooze.set', { workspaceId: 'w1', until: Date.now() - 1 }), /future/)
  assert.deepEqual(await worker.request('snooze.clear', { workspaceId: 'w1' }), {})
  assert.deepEqual(host.data().storage.snoozes, {})
  await worker.deactivate()
})

test('task.open opens the workspace', async () => {
  const host = mockHost({ results: { 'workspace.open': { opened: true } } })
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('task.open', { workspaceId: 'w-auth' }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'w-auth' }])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('thread.sendBack stamps the time in storage; removed workspaces are dropped', async () => {
  const now = Date.now()
  const host = mockHost({
    results: { 'workspace.list': workspaceList(now), 'project.list': projectList },
    storage: { sentBack: { gone: 1 } }
  })
  const worker = await mountWorker(main, { host })
  const back = await worker.request('thread.sendBack', { workspaceId: 'w-main' })
  assert.ok(back['w-main']! >= now)
  const answer = await worker.request('tasks.list')
  assert.deepEqual(Object.keys(answer.sentBack), ['w-main'])
  assert.deepEqual(Object.keys(host.data().storage.sentBack as object), ['w-main'])
  await worker.deactivate()
})

test('status bar: count of tasks that need attention, amber when one needs you', async () => {
  const { statusFor } = await import('./worker')
  const base = { snoozes: {}, sentBack: {}, currentId: null, truncated: false, fetchedAt: 0 }
  const task = (id: string, state: 'permission' | 'inactive', unread: boolean) =>
    ({ id, kind: 'worktree' as const, name: id, project: 'p', projectId: 'p', branch: id, state, unread, lastActivityAt: 1 })
  assert.equal(statusFor({ ...base, tasks: [task('quiet', 'inactive', false)] }, 10).text, 'Tasks')
  const done = statusFor({ ...base, tasks: [task('v2', 'inactive', true)] }, 10)
  assert.deepEqual([done.text, done.tone], ['1', 'success'])
  assert.match(done.tooltip, /1 needs attention: v2/)
  const needs = statusFor({ ...base, tasks: [task('v2', 'inactive', true), task('auth', 'permission', false)] }, 10)
  assert.deepEqual([needs.text, needs.tone], ['2', 'warning'])
  const snoozed = statusFor({ ...base, snoozes: { v2: 99 }, tasks: [task('v2', 'inactive', true)] }, 10)
  assert.equal(snoozed.text, 'Tasks', 'a snoozed task does not count')
})

test('activating sets the status bar item from the list', async () => {
  const now = Date.now()
  const host = mockHost({ results: { 'workspace.list': workspaceList(now), 'project.list': projectList } })
  const worker = await mountWorker(main, { host })
  await new Promise((r) => setTimeout(r, 50))
  const calls = host.callsOf('statusBar.update') as { id: string; text: string; tone: string }[]
  assert.equal(calls.at(-1)?.id, 'tasks-status')
  assert.equal(calls.at(-1)?.tone, 'warning', 'the fixture has a task waiting for permission')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('a send-back ends when the thread works again, needs you, or gets a new unread reply', async () => {
  const { endSentBack } = await import('./worker')
  const t = (id: string, state: 'working' | 'permission' | 'inactive', unread: boolean) =>
    ({ id, kind: 'main' as const, name: 'main', project: 'p', projectId: 'p', branch: 'main', state, unread, lastActivityAt: 1 })
  const back = { busy: 5, needs: 5, replied: 5, read: 5, quiet: 5 }
  const prev = new Map([['replied', false], ['read', true], ['quiet', false]])
  const out = endSentBack(back, [t('busy', 'working', false), t('needs', 'permission', false), t('replied', 'inactive', true), t('read', 'inactive', true), t('quiet', 'inactive', false)], prev)
  assert.deepEqual(Object.keys(out).sort(), ['quiet', 'read'], 'an unread reply that was already there when sent back keeps it home')
})

test('task.startDev opens the workspace and runs dev.sh in a focused "dev" terminal', async () => {
  const host = mockHost({
    results: {
      'workspace.open': { opened: true },
      'terminal.create': { terminalId: 't-1' },
      'terminal.focus': { focused: true }
    }
  })
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('task.startDev', { workspaceId: 'w-auth' }), { terminalId: 't-1', focused: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'w-auth' }])
  assert.deepEqual(host.callsOf('terminal.create'), [{ workspaceId: 'w-auth', title: 'dev', command: main.DEV_COMMAND }])
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't-1' }])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})
