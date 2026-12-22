// Sample rows for design work: src/preview.test.ts renders them (SESSIONS_PREVIEW=1).
import type { Task } from './protocol'
import type { ViewState } from './view'

export function sampleState(now: number): ViewState {
const M = 60_000
  const D = 1440 * M
  const t = (name: string, project: string, projectId: string, over: Partial<Task> = {}): Task => ({
  id: name, kind: 'worktree', name, project, projectId, branch: null, state: 'inactive', unread: false, lastActivityAt: now - 30 * M, ...over
})
  const tasks: Task[] = [
  t('Fix checkout redirect loop', 'acme-shop', 'f', { state: 'permission', lastActivityAt: now - 2 * M, branch: 'fix/checkout-loop' }),
  t('v2', 'initech', 'b', { unread: true, lastActivityAt: now - 3 * M }),
  t('AC-101 Extend refund flow to handle unpaid orders', 'globex', 'k', { unread: true, lastActivityAt: now - 40 * M }),
  t('Fix Google Analytics events', 'acme-shop', 'f', { lastActivityAt: now - 9 * 60 * M }),
  t('Favourites', 'acme-shop', 'f', { lastActivityAt: now - 7 * D, branch: 'feature/favourites' }),
  t('chat-integration', 'umbrella', 'u', { lastActivityAt: now - 28 * D }),
  t('api-pagination', 'umbrella', 'u', { state: 'working', lastActivityAt: now - 20_000 }),
  t('staging', 'acme-shop', 'f'),
  t('main', 'globex', 'k', { id: 'main-k', kind: 'main', branch: 'main', unread: true, lastActivityAt: now - 5 * M }),
  t('main', 'initech', 'b', { id: 'main-b', kind: 'main', branch: 'main', lastActivityAt: now - 4 * D }),
  t('Organizer', null as never, null as never, { kind: 'bot', project: null, projectId: null, lastActivityAt: now - 2 * D })
]
  return {
  answer: { tasks, snoozes: {}, sentBack: {}, currentId: null, truncated: false, fetchedAt: now },
  error: null,
  loading: false,
  snoozes: { staging: now + 3 * 60 * M },
  sentBack: {},
  mainsOpen: true,
  tracker: {},
  workingOpen: true,
  snoozedOpen: true,
  currentId: 'Fix Google Analytics events',
  menuFor: null,
  icons: {},
  groups: { f: 'g1-44898602', k: 'g1-44898602', b: 'g2-6376b23f', u: 'g2-6376b23f' },
  prs: {
    'Fix checkout redirect loop': { number: 881, title: 'Fix loop', url: 'u', state: 'open', checks: 'pending', review: null },
    'AC-101 Extend refund flow to handle unpaid orders': { number: 412, title: 'Refunds', url: 'u', state: 'open', checks: 'failing', review: 'changes' },
    Favourites: { number: 837, title: 'Favourites', url: 'u', state: 'draft', checks: 'passing', review: null },
    'Fix Google Analytics events': { number: 875, title: 'GA4', url: 'u', state: 'open', checks: 'passing', review: 'approved' },
    'chat-integration': { number: 6, title: 'Chat', url: 'u', state: 'merged', checks: null, review: null }
  },
  ports: {
    'Fix checkout redirect loop': {
      count: 2,
      routes: [
        { hostname: 'checkout.acme.localhost', url: 'https://checkout.acme.localhost', port: 4911 },
        { hostname: 'acme.localhost', url: 'https://acme.localhost', port: 4910 }
      ]
    }
  },
  git: { 'AC-101 Extend refund flow to handle unpaid orders': { dirty: 15, unpushed: 3, behind: 0, upstream: false }, Favourites: { dirty: 0, unpushed: 0, behind: 12, upstream: true } },
  jira: { 'Fix Google Analytics events': { key: 'FH-1121', title: 'Fix Google Analytics events', url: 'u', status: { name: 'Waiting / Staging', category: 'progress' } } },
  prError: null,
  stages: {
    'Fix checkout redirect loop': { status: 'in-progress', comment: '' },
    v2: { status: 'todo', comment: 'Split budget per category' },
    'AC-101 Extend refund flow to handle unpaid orders': { status: 'status-5', comment: 'Test refunds on staging with a real unpaid order' },
    'Fix Google Analytics events': { status: 'in-progress', comment: '' },
    Favourites: { status: 'status-6', comment: '' },
    'chat-integration': { status: 'in-progress', comment: '' }
  },
  stagePicked: {},
  statuses: [
    { id: 'todo', label: 'Plan', color: 'neutral', icon: 'circle' },
    { id: 'in-progress', label: 'Development', color: 'conductor-progress', icon: 'conductor-progress' },
    { id: 'status-5', label: 'Testing', color: 'amber', icon: 'timer' },
    { id: 'in-review', label: 'Awaiting Review', color: 'blue', icon: 'circle-pause' },
    { id: 'status-6', label: 'Ready to Deploy', color: 'rose', icon: 'circle-play' },
    { id: 'completed', label: 'Deployed', color: 'conductor-review', icon: 'conductor-review' }
  ]
}

}
