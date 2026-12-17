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

test('status bar: route count in green, "Portless" when idle, a warning when portless is missing', () => {
  const ws = { id: 'w', name: 'checkout', path: '/w' }
  const r = (hostname: string) => ({ hostname, url: `https://${hostname}`, port: 1, pid: 1, registeredAt: 1, cwd: '/w' })
  const base = { error: null, workspace: ws, routes: [], groups: [], binary: 'x', fetchedAt: 1 }
  const busy = main.statusFor({ ...base, routes: [r('checkout.api.acme.localhost'), r('checkout.acme.localhost')] })
  assert.equal(busy.text, '2')
  assert.equal(busy.tone, 'success')
  assert.ok(busy.tooltip.startsWith('2 routes in checkout: checkout.acme, checkout.api.acme.'), busy.tooltip)
  assert.ok(busy.tooltip.endsWith('(⌘⇧P)'))
  assert.deepEqual(main.statusFor(base), { text: 'Portless', tone: 'neutral', tooltip: 'No portless routes in checkout. Open Portless URLs (⌘⇧P)' })
  assert.equal(main.statusFor({ ...base, error: { kind: 'missing', message: 'portless was not found.' } }).tone, 'warning')
})

test('activating registers the open command and sets the status bar item', async () => {
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [], truncated: false },
      'workspace.readContext': { workspaceId: 'w', branch: '', displayName: 'w', terminals: [] },
      'statusBar.update': { ok: true }
    }
  })
  const worker = await mountWorker(main, { host })
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.ok(host.calls.some((c: { method: string }) => c.method === 'statusBar.update'), JSON.stringify(host.calls))
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})
