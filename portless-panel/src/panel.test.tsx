// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { RoutesAnswer } from './protocol'

/** Everything drawn, props included, as one string. */
const drawn = (view: { tree(): unknown }) => JSON.stringify(view.tree())

const route = (hostname: string, port: number, cwd: string | null) => ({
  hostname,
  url: `https://${hostname}`,
  port,
  pid: cwd ? 42 : null,
  registeredAt: cwd ? Date.now() - 60_000 : null,
  cwd
})

const WS = { id: 'wt-1', name: 'checkout', path: '/w/checkout' }

function answer(partial: Partial<RoutesAnswer>): RoutesAnswer {
  return { error: null, workspace: WS, routes: [], groups: [], binary: '/bin/portless', fetchedAt: 1, ...partial }
}

test('lists the workspace routes with shortened names', async () => {
  const routes = [route('checkout.acme.localhost', 4910, '/w/checkout'), route('checkout.api.acme.localhost', 4716, '/w/checkout')]
  const host = mockHost({ requests: { 'routes.get': () => answer({ routes }) } })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'checkout' }))
  assert.ok(drawn(view).includes('"api.acme"'), drawn(view))
  assert.ok(drawn(view).includes('→ localhost:4716'))
  const items = JSON.stringify(view.tree()).match(/"type":"ListItem","key":"[^"]*","props":\{[^}]*\}/g) ?? []
  assert.equal(items.length, 2, drawn(view))
  assert.ok(!drawn(view).includes('"current"'), drawn(view))
  assert.ok(drawn(view).includes('{"size":"sm","weight":"semibold","tone":"success","truncate":true},"children":["acme"]'), drawn(view))
  assert.ok(items[1]!.includes('"title":"api.acme"'), drawn(view))
  assert.ok(!drawn(view).includes('"main"'), drawn(view))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('empty state, then Show all groups every route', async () => {
  const groups = [
    { key: 'ws:main', label: 'acme-shop', detail: '~/Documents/GitHub/acme-shop', routes: [route('acme.localhost', 4900, '/m')] },
    { key: 'none', label: 'No process (alias)', detail: null, routes: [route('alias.localhost', 3000, null)] }
  ]
  const host = mockHost({ requests: { 'routes.get': () => answer({ groups }) } })
  const view = await mount(panel, { host })
  assert.ok(drawn(view).includes('No portless routes for this workspace'))
  await view.toggle({ label: 'Show all' })
  assert.ok(drawn(view).includes('No process (alias)'))
  assert.ok(drawn(view).includes('"alias"'))
  assert.ok(!drawn(view).includes('No portless routes for this workspace'))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('shows a clear message when portless is missing', async () => {
  const host = mockHost({
    requests: { 'routes.get': () => answer({ error: { kind: 'missing', message: 'portless was not found' } }) }
  })
  const view = await mount(panel, { host })
  assert.ok(drawn(view).includes('portless not found'), drawn(view))
  await view.unmount()
})

test('empty state shows Start (no Restart); pressing it requests dev.start once', async () => {
  const started: unknown[] = []
  const host = mockHost({
    requests: {
      'routes.get': () => answer({}),
      'dev.start': (input) => {
        started.push(input)
        return { terminalId: 't1', focused: true }
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Start' }), drawn(view))
  assert.equal(view.find({ text: 'Restart' }), null)
  assert.deepEqual(started, [], 'nothing starts on load')
  await view.press({ text: 'Start' })
  assert.deepEqual(started, [{ workspaceId: 'wt-1' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('with routes the header shows Restart and the empty-state Start is gone', async () => {
  const started: unknown[] = []
  const routes = [route('checkout.acme.localhost', 4910, '/w/checkout')]
  const host = mockHost({
    requests: {
      'routes.get': () => answer({ routes }),
      'dev.start': (input) => {
        started.push(input)
        return { terminalId: 't1', focused: true }
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Restart' }), drawn(view))
  assert.equal(view.find({ text: 'Start' }), null)
  assert.deepEqual(started, [])
  await view.press({ text: 'Restart' })
  assert.deepEqual(started, [{ workspaceId: 'wt-1' }])
  await view.unmount()
})

test('no focused workspace hides both buttons', async () => {
  const host = mockHost({ requests: { 'routes.get': () => answer({ workspace: null }) } })
  const view = await mount(panel, { host })
  assert.ok(drawn(view).includes('No portless routes for this workspace'))
  assert.equal(view.find({ text: 'Start' }), null)
  assert.equal(view.find({ text: 'Restart' }), null)
  await view.unmount()
})

test('a failed dev.start shows an error callout', async () => {
  const host = mockHost({
    requests: {
      'routes.get': () => answer({}),
      'dev.start': () => {
        throw new Error('terminal refused')
      }
    }
  })
  const view = await mount(panel, { host })
  await view.press({ text: 'Start' })
  assert.ok(drawn(view).includes('Could not start dev'), drawn(view))
  assert.ok(drawn(view).includes('terminal refused'))
  await view.unmount()
})
