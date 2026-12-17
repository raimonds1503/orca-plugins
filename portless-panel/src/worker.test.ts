// Runs src/worker.ts's activate(orca) over a mock host; portless itself is whatever this machine has.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('answers routes.get with a well-formed answer', async () => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'w', kind: 'folder', name: 'nowhere', path: '/nonexistent/ws', branch: null, hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'w', branch: '', displayName: 'nowhere', terminals: [] }
    }
  })
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('routes.get', {})
  assert.equal(answer.workspace?.id, 'w')
  assert.deepEqual(answer.routes, [])
  if (answer.error) assert.ok(['missing', 'failed'].includes(answer.error.kind))
  else assert.ok(Array.isArray(answer.groups))
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('dev.start opens a "dev" terminal running dev.sh in the workspace, then focuses it', async () => {
  const host = mockHost({
    results: {
      'terminal.create': { terminalId: 'term-7' },
      'terminal.focus': { focused: true }
    }
  })
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('dev.start', { workspaceId: 'ws-1' })
  assert.deepEqual(answer, { terminalId: 'term-7', focused: true })
  assert.deepEqual(
    host.callsOf('terminal.create'),
    [{ workspaceId: 'ws-1', title: 'dev', command: 'sh "$HOME/.local/bin/dev.sh"' }]
  )
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 'term-7' }])
  const order = host.calls.map((c) => c.method).filter((m) => m.startsWith('terminal.'))
  assert.deepEqual(order, ['terminal.create', 'terminal.focus'])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('activating the worker never opens a terminal', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  assert.deepEqual(host.callsOf('terminal.create'), [])
  await worker.deactivate()
})

test('dev.start without a workspace is refused before any host call', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  await assert.rejects(worker.request('dev.start', { workspaceId: '' }), /No workspace/)
  assert.deepEqual(host.callsOf('terminal.create'), [])
  await worker.deactivate()
})
