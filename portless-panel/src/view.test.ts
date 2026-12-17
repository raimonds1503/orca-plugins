// `orca plugin test .` runs this in Node: the panel's markup for each state, as strings.
import { assert, test } from 'orca/testing'
import type { RoutesAnswer } from './protocol'
import { renderPanel, type ViewState } from './view'

const NOW = Date.now()

const route = (hostname: string, port: number, cwd: string | null) => ({
  hostname,
  url: `https://${hostname}`,
  port,
  pid: cwd ? 42 : null,
  registeredAt: cwd ? NOW - 12 * 60_000 : null,
  cwd
})

const WS = { id: 'wt-1', name: 'checkout', path: '/w/checkout' }

function answer(partial: Partial<RoutesAnswer>): RoutesAnswer {
  return { error: null, workspace: WS, routes: [], groups: [], binary: '/bin/portless', fetchedAt: 1, ...partial }
}

function view(over: Partial<ViewState>): string {
  return renderPanel({ answer: null, focusName: null, error: null, startError: null, starting: false, showAll: false, ...over }, NOW)
}

test('lists the workspace routes, main first, with the shared prefix taken off', () => {
  const routes = [route('checkout.api.acme.localhost', 4716, '/w/checkout'), route('checkout.acme.localhost', 4910, '/w/checkout')]
  const html = view({ answer: answer({ routes }) })
  assert.match(html, /<span class="title-text">checkout<\/span><span class="count">2<\/span>/)
  assert.match(html, /<span class="prefix">checkout\.\*<\/span>/)
  const rows = html.match(/<button class="row[^"]*"[^>]*>/g) ?? []
  assert.equal(rows.length, 2, html)
  assert.match(rows[0]!, /class="row main-route" data-url="https:\/\/checkout\.acme\.localhost"/)
  assert.match(html, /<span class="name">api\.acme<\/span>/)
  assert.match(html, /→ localhost:4716/)
  assert.match(html, /<span class="time" title="Up 12m">12m<\/span>/)
})

test('empty state has Start and no Restart; disabled while starting', () => {
  const html = view({ answer: answer({}) })
  assert.match(html, /No portless routes for this workspace/)
  assert.match(html, /No dev server running/)
  assert.match(html, /<button class="btn sm" data-start="wt-1"/)
  assert.ok(!/Restart/.test(html))
  assert.match(view({ answer: answer({}), starting: true }), /data-start="wt-1" title="[^"]*" disabled>.*Starting…/s)
})

test('with routes the header has Restart and no Start', () => {
  const html = view({ answer: answer({ routes: [route('checkout.acme.localhost', 4910, '/w/checkout')] }) })
  assert.match(html, /class="text-btn" data-start="wt-1"/)
  assert.ok(!/<span>Start<\/span>/.test(html))
})

test('no focused workspace: no buttons', () => {
  const html = view({ answer: answer({ workspace: null }) })
  assert.match(html, /Orca has no local folder/)
  assert.ok(!/data-start/.test(html))
})

test('All routes is collapsed until opened, then groups every route', () => {
  const groups = [
    { key: 'ws:wt-1', label: 'acme-shop · checkout', detail: '~/w/checkout', routes: [route('acme.localhost', 4900, '/w/checkout')] },
    { key: 'none', label: 'No process (alias)', detail: null, routes: [route('alias.localhost', 3000, null)] }
  ]
  const closed = view({ answer: answer({ groups }) })
  assert.match(closed, /All routes<\/span><span class="count">2<\/span>/)
  assert.ok(!/No process \(alias\)/.test(closed))
  const open = view({ answer: answer({ groups }), showAll: true })
  assert.match(open, /class="shelf-h toggle open"/)
  assert.match(open, /<div class="group current">/)
  assert.match(open, /No process \(alias\)/)
  assert.match(open, /<span class="pill tone-neutral">alias<\/span>/)
})

test('errors: portless missing, worker silent, dev.start failed; names are escaped', () => {
  assert.match(view({ answer: answer({ error: { kind: 'missing', message: 'portless was not found' } }) }), /error warning.*portless not found/s)
  assert.match(view({ error: 'timed out' }), /Worker did not answer<\/b>timed out/)
  assert.ok(!/skeleton/.test(view({ error: 'timed out' })))
  assert.match(view({ answer: answer({}), startError: 'terminal refused' }), /Could not start dev<\/b>terminal refused/)
  assert.match(view({ answer: answer({ workspace: { ...WS, name: '<b>x</b>' } }) }), /&lt;b&gt;x&lt;\/b&gt;/)
})

test('before the first answer: the focused name and a skeleton', () => {
  const html = view({ focusName: 'feature/checkout' })
  assert.match(html, /feature\/checkout/)
  assert.match(html, /class="skeleton"/)
})
