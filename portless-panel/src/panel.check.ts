// `orca plugin check` renders the panel once per scenario, each with the worker on a fresh host.
// The worker runs for real here. The `checkout` and `showAll` workspaces are made-up examples
// (ids, paths and project), so these scenarios show the empty state on every machine.
import { defineCheck } from 'orca/testing'

const HOME = '/Users/me'
const CHECKOUT = {
  id: 'identity:wt2:local:00000000-0000-4000-8000-000000000001',
  kind: 'worktree' as const,
  name: 'feature/checkout',
  project: 'acme-shop',
  path: `${HOME}/orca/workspaces/acme-shop/checkout`,
  branch: 'feature/checkout',
  hostId: 'local'
}
const MAIN = {
  id: 'identity:wt2:local:00000000-0000-4000-8000-000000000002',
  kind: 'worktree' as const,
  name: 'main',
  project: 'acme-shop',
  path: `${HOME}/Documents/GitHub/acme-shop`,
  branch: 'main',
  hostId: 'local'
}
const focused = {
  'workspace.readContext': { workspaceId: CHECKOUT.id, branch: CHECKOUT.branch, displayName: CHECKOUT.name, terminals: [] },
  'workspace.list': { workspaces: [CHECKOUT, MAIN], truncated: false }
}

// A local folder no dev server runs in: the empty state with its Start button.
const QUIET = {
  id: 'check:quiet',
  kind: 'folder' as const,
  name: 'quiet-folder',
  path: '/private/var/empty',
  branch: null,
  hostId: 'local'
}

export default defineCheck({
  startButton: {
    results: {
      'workspace.readContext': { workspaceId: QUIET.id, branch: '', displayName: QUIET.name, terminals: [] },
      'workspace.list': { workspaces: [QUIET], truncated: false }
    }
  },
  unfocused: {},
  missingWorkspace: {
    results: {
      'workspace.readContext': { workspaceId: 'gone', branch: 'main', displayName: 'gone', terminals: [] },
      'workspace.list': { workspaces: [], truncated: false }
    }
  },
  checkout: { results: focused },
  showAll: { results: focused, persisted: { plugin: { showAll: true } } }
})
