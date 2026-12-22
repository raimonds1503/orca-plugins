import { assert, test } from 'orca/testing'
import { PR_PENDING_TTL_MS, PR_TTL_MS, primePrCache, prCacheSnapshot, prsByBranch, prTtl, rollupChecks, toPrInfo } from './decor'

const pr = (over: Record<string, unknown>) => ({
  number: 1, title: 't', url: 'https://github.com/o/r/pull/1', state: 'OPEN', isDraft: false, headRefName: 'b',
  updatedAt: '2026-12-01T00:00:00Z', reviewDecision: null, statusCheckRollup: [], ...over
}) as Parameters<typeof toPrInfo>[0]

test('check rollup: failing beats pending beats passing', () => {
  assert.equal(rollupChecks([]), null)
  assert.equal(rollupChecks([{ status: 'COMPLETED', conclusion: 'SUCCESS' }, { state: 'SUCCESS' }]), 'passing')
  assert.equal(rollupChecks([{ status: 'COMPLETED', conclusion: 'SUCCESS' }, { status: 'IN_PROGRESS' }]), 'pending')
  assert.equal(rollupChecks([{ status: 'IN_PROGRESS' }, { status: 'COMPLETED', conclusion: 'FAILURE' }]), 'failing')
  assert.equal(rollupChecks([{ state: 'PENDING' }]), 'pending')
})

test('PR state, draft and review', () => {
  assert.equal(toPrInfo(pr({ isDraft: true })).state, 'draft')
  assert.equal(toPrInfo(pr({ state: 'MERGED' })).state, 'merged')
  assert.equal(toPrInfo(pr({ state: 'MERGED', statusCheckRollup: [{ state: 'FAILURE' }] })).checks, null)
  assert.equal(toPrInfo(pr({ reviewDecision: 'APPROVED' })).review, 'approved')
  assert.equal(toPrInfo(pr({ reviewDecision: 'CHANGES_REQUESTED' })).review, 'changes')
})

test('one PR per branch: open first, then the newest', () => {
  const map = prsByBranch([
    pr({ number: 1, state: 'CLOSED', updatedAt: '2026-12-05T00:00:00Z' }),
    pr({ number: 2, state: 'OPEN', updatedAt: '2026-12-01T00:00:00Z' }),
    pr({ number: 3, headRefName: 'c', state: 'MERGED', updatedAt: '2026-11-01T00:00:00Z' }),
    pr({ number: 4, headRefName: 'c', state: 'CLOSED', updatedAt: '2026-12-01T00:00:00Z' })
  ])
  assert.equal(map.get('b')!.number, 2)
  assert.equal(map.get('c')!.number, 4)
})

test('PRs are cached 30 minutes, 2 while any open PR has checks running', () => {
  const info = (checks: 'passing' | 'pending' | null) => ({ number: 1, title: 't', url: 'u', state: 'open' as const, checks, review: null })
  assert.equal(prTtl(new Map([['a', info('passing')], ['b', info(null)]])), PR_TTL_MS)
  assert.equal(prTtl(new Map([['a', info('passing')], ['b', info('pending')]])), PR_PENDING_TTL_MS)
  assert.equal(PR_TTL_MS, 30 * 60_000)
})

test('the cache survives a worker restart through a stored snapshot', () => {
  const pr = { number: 7, title: 't', url: 'u', state: 'draft' as const, checks: 'passing' as const, review: null }
  primePrCache({ '/repo': { at: 123, prs: { 'feature/x': pr } } })
  assert.deepEqual(prCacheSnapshot(), { '/repo': { at: 123, prs: { 'feature/x': pr } } })
  primePrCache({ '/other': { at: 1, prs: {} } })
  assert.deepEqual(Object.keys(prCacheSnapshot()), ['/repo'], 'priming only fills an empty cache')
})

test('portless routes go to the deepest workspace holding their process', async () => {
  const { routesByWorkspace, parseRoutes, parseLsof } = await import('./ports')
  const routes = parseRoutes('{"routes":[{"hostname":"a.localhost","pid":11},{"hostname":"b.localhost","pid":12},{"hostname":"alias.localhost"}]}')
  const cwds = parseLsof('p11\nn/w/shop/feature\np12\nn/elsewhere\n')
  const located = routes.map((r) => ({ ...r, cwd: r.pid ? (cwds.get(r.pid) ?? null) : null }))
  const out = routesByWorkspace(located, [{ id: 'main', path: '/w/shop' }, { id: 'feat', path: '/w/shop/feature' }])
  assert.deepEqual(out, { feat: { count: 1, routes: [{ hostname: 'a.localhost', url: 'https://a.localhost', port: 0 }] } })
})

test('git status: changed entries and ahead/behind', async () => {
  const { parseStatus } = await import('./gitstate')
  const out = parseStatus('# branch.oid abc\n# branch.head feat\n# branch.upstream origin/feat\n# branch.ab +2 -35\n1 .M N... 100644 100644 100644 a b src/x.ts\n? new.txt\n')
  assert.deepEqual(out, { dirty: 2, upstream: true, ahead: 2, behind: 35 })
  assert.deepEqual(parseStatus('# branch.oid abc\n# branch.head wip\n'), { dirty: 0, upstream: false, ahead: 0, behind: 0 })
})

test('Jira links come from Orca worktree rows; status from the issue', async () => {
  const { linksFromWorktrees, statusFromIssue } = await import('./jira')
  const links = linksFromWorktrees([
    { identity: { key: 'wt2:local:a' }, linkedItems: [{ provider: 'github', type: 'pr', url: 'u' }, { provider: 'jira', identifier: 'FH-1', title: 'T', url: 'https://j/FH-1' }] },
    { identity: { key: 'wt2:local:b' }, linkedItems: [{ provider: 'github', type: 'pr', url: 'u' }] }
  ])
  assert.deepEqual([...links], [['identity:wt2:local:a', { key: 'FH-1', title: 'T', url: 'https://j/FH-1' }]])
  assert.deepEqual(statusFromIssue({ status: { name: 'Waiting / Staging', categoryKey: 'indeterminate' } }), { name: 'Waiting / Staging', category: 'progress' })
  assert.deepEqual(statusFromIssue({ status: { name: 'Done', categoryKey: 'done' } }), { name: 'Done', category: 'done' })
  assert.deepEqual(statusFromIssue({ status: { name: 'To Do', categoryKey: 'new' } }), { name: 'To Do', category: 'todo' })
  assert.equal(statusFromIssue({}), null)
})

test('stages come from Orca worktree rows; changes become `orca worktree set` arguments', async () => {
  const { stagesFromWorktrees, stageArgs } = await import('./stage')
  assert.deepEqual(stagesFromWorktrees([{ identity: { key: 'k1' }, workspaceStatus: 'todo', comment: 'idea' }, { identity: { key: 'k2' } }, {}]), {
    'identity:k1': { status: 'todo', comment: 'idea' },
    'identity:k2': { status: 'in-progress', comment: '' }
  })
  assert.deepEqual(stageArgs('identity:k1', { status: 'in-review' }), ['worktree', 'set', '--worktree', 'identity:k1', '--workspace-status', 'in-review'])
  assert.deepEqual(stageArgs('identity:k1', { comment: '' }), ['worktree', 'set', '--worktree', 'identity:k1', '--comment='])
})

test("Orca's board statuses come from its ui state, with the defaults as a fallback", async () => {
  const { statusesFromUi } = await import('./stage')
  const { DEFAULT_STATUSES } = await import('./protocol')
  assert.deepEqual(statusesFromUi({ workspaceStatuses: [{ id: 'idea', label: 'Idea', color: 'violet', icon: 'flag' }, { id: 'x' }, { label: 'no id' }] }), [
    { id: 'idea', label: 'Idea', color: 'violet', icon: 'flag' },
    { id: 'x', label: 'x', color: 'neutral', icon: 'circle' }
  ])
  assert.deepEqual(statusesFromUi({}), DEFAULT_STATUSES)
  assert.deepEqual(statusesFromUi({ workspaceStatuses: [] }), DEFAULT_STATUSES)
})

test("a repo's default branch comes from origin/HEAD", async () => {
  const { defaultBranchFromRef } = await import('./decor')
  assert.equal(defaultBranchFromRef('origin/main\n'), 'main')
  assert.equal(defaultBranchFromRef('origin/release/2026'), 'release/2026')
  assert.equal(defaultBranchFromRef(''), null)
})

test("Orca's database is read read-only while its write-ahead log exists, else as an immutable file", async () => {
  const { sqliteUris } = await import('./stage')
  assert.deepEqual(sqliteUris('/d/p.db', true), ['file:/d/p.db?mode=ro', 'file:/d/p.db?immutable=1'])
  assert.deepEqual(sqliteUris('/d/p.db', false), ['file:/d/p.db?immutable=1', 'file:/d/p.db?mode=ro'])
})
