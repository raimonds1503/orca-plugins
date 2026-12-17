import { assert, test } from 'orca/testing'
import { groupRoutes, isInside, parseLsof, parseRoutes, mainFirst, pickMain, shortenHostnames } from './match'
import type { Route } from './protocol'

const MAIN = '/Users/me/Documents/GitHub/acme-shop'
const WT = '/Users/me/orca/workspaces/acme-shop/checkout'

test('isInside uses a path separator, so sibling and nested checkouts stay apart', () => {
  assert.equal(isInside(MAIN, MAIN), true)
  assert.equal(isInside(MAIN + '/apps/web', MAIN), true)
  assert.equal(isInside(MAIN + '-old', MAIN), false)
  assert.equal(isInside(WT, MAIN), false)
  assert.equal(isInside(MAIN, WT), false)
  assert.equal(isInside(WT + '/', WT), true)
  assert.equal(isInside('/Users/me/orca/workspaces/acme-shop/checkout2', WT), false)
})

test('parses portless and lsof output', () => {
  const routes = parseRoutes(
    JSON.stringify({ routes: [{ hostname: 'a.localhost', url: 'https://a.localhost', port: 1, pid: 7, registeredAt: 5 }, { hostname: 'alias.localhost', port: 2 }] })
  )
  assert.deepEqual(routes[1], { hostname: 'alias.localhost', url: 'https://alias.localhost', port: 2, pid: null, registeredAt: null })
  assert.throws(() => parseRoutes('{"nope":1}'))
  const cwds = parseLsof('p7\nfcwd\nn/tmp/x\np9\nfcwd\nn/tmp/y z\n')
  assert.deepEqual([...cwds], [[7, '/tmp/x'], [9, '/tmp/y z']])
})

test('groups by deepest owning workspace; aliases go last', () => {
  const r = (hostname: string, cwd: string | null): Route => ({ hostname, url: 'https://' + hostname, port: 1, pid: cwd ? 1 : null, registeredAt: 1, cwd })
  const groups = groupRoutes(
    [r('b.localhost', WT + '/apps'), r('a.localhost', WT), r('m.localhost', MAIN), r('x.localhost', null), r('o.localhost', '/srv/other')],
    [{ id: 'main', name: 'acme-shop', path: MAIN }, { id: 'wt', name: 'checkout', path: WT }, { id: 'root', name: 'all', path: '/Users/me/orca' }],
    '/Users/me'
  )
  assert.deepEqual(groups.map((g) => [g.label, g.routes.map((x) => x.hostname)]), [
    ['/srv/other', ['o.localhost']],
    ['acme-shop', ['m.localhost']],
    ['checkout', ['a.localhost', 'b.localhost']],
    ['No process (alias)', ['x.localhost']]
  ])
  assert.equal(groups[2]!.detail, '~/orca/workspaces/acme-shop/checkout')
})

test('shortens a shared branch prefix', () => {
  assert.deepEqual(shortenHostnames(['checkout.acme.localhost', 'checkout.api.acme.localhost']), {
    prefix: 'checkout',
    names: ['acme', 'api.acme']
  })
  assert.deepEqual(shortenHostnames(['acme.localhost', 'api.acme.localhost']), {
    prefix: null,
    names: ['acme', 'api.acme']
  })
})

test('pickMain picks the hostname with the fewest labels, none on a tie or a single route', () => {
  assert.equal(pickMain(['fix-google-analytics-events.acme.localhost', 'fix-google-analytics-events.api.acme.localhost']), 0)
  assert.equal(pickMain(['pb.easy-meals.localhost', 'easy-meals.localhost']), 1)
  assert.equal(pickMain(['acme.localhost', 'studio.acme.localhost']), 0)
  assert.equal(pickMain(['a.x.localhost', 'b.x.localhost', 'c.d.x.localhost']), null)
  assert.equal(pickMain(['acme.localhost']), null)
  assert.equal(pickMain([]), null)
})

test('mainFirst moves the main route to the top and keeps the rest in order', () => {
  const h = (...names: string[]) => names.map((hostname) => ({ hostname }))
  const moved = mainFirst(h('a.easy-meals.localhost', 'easy-meals.localhost', 'pb.easy-meals.localhost'))
  assert.equal(moved.hasMain, true)
  assert.deepEqual(moved.routes.map((r) => r.hostname), ['easy-meals.localhost', 'a.easy-meals.localhost', 'pb.easy-meals.localhost'])
  const tie = mainFirst(h('a.x.localhost', 'b.x.localhost', 'c.d.x.localhost'))
  assert.deepEqual([tie.hasMain, tie.routes.map((r) => r.hostname)], [false, ['a.x.localhost', 'b.x.localhost', 'c.d.x.localhost']])
  assert.deepEqual(mainFirst(h('acme.localhost')), { routes: h('acme.localhost'), hasMain: false })
})
