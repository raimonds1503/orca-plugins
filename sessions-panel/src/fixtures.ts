// Sample Orca answers shared by the tests and `orca plugin check` scenarios.
const MIN = 60_000

export function workspaceList(now: number) {
  return {
    truncated: false,
    workspaces: [
      { id: 'w-auth', kind: 'worktree' as const, name: 'fix-auth', project: 'webshop', projectId: 'p-web', path: '/w/webshop/fix-auth', branch: 'fix-auth', hostId: 'local', status: { state: 'permission' as const, unread: true, terminalCount: 1, lastActivityAt: now - 2 * MIN } },
      { id: 'w-docs', kind: 'worktree' as const, name: 'docs-refresh', project: 'handbook', projectId: 'p-docs', path: '/w/handbook/docs', branch: 'docs-refresh', hostId: 'local', status: { state: 'done' as const, unread: true, terminalCount: 1, lastActivityAt: now - 5 * MIN } },
      { id: 'w-api', kind: 'worktree' as const, name: 'api-pagination', project: 'webshop', projectId: 'p-web', path: '/w/webshop/api', branch: 'feat/api-pagination', hostId: 'local', status: { state: 'working' as const, unread: false, terminalCount: 2, lastActivityAt: now - 10_000 } },
      { id: 'w-main', kind: 'worktree' as const, name: 'main', project: 'handbook', projectId: 'p-docs', path: '/w/handbook', branch: 'main', hostId: 'local', status: { state: 'inactive' as const, unread: false, terminalCount: 0, lastActivityAt: now - 26 * 60 * MIN } },
      { id: 'w-old', kind: 'worktree' as const, name: 'spike-search', project: 'webshop', projectId: 'p-web', path: '/w/webshop/spike', branch: 'spike-search', hostId: 'local', status: { state: 'done' as const, unread: false, terminalCount: 1, lastActivityAt: now - 3 * 60 * MIN } },
      { id: 'f-notes', kind: 'folder' as const, name: 'Notes', project: null, projectId: null, path: '/w/notes', branch: null, hostId: null, status: { state: 'done' as const, unread: true, terminalCount: 1, lastActivityAt: now - MIN } },
      { id: 'w-secret', kind: 'worktree' as const, name: 'hidden-ws', project: 'archive', projectId: 'p-hidden', path: '/w/archive/x', branch: 'x', hostId: 'local', status: { state: 'done' as const, unread: true, terminalCount: 0, lastActivityAt: now } }
    ]
  }
}

export const projectList = {
  truncated: false,
  projects: [
    { id: 'p-web', name: 'webshop', kind: 'git' as const, hostId: 'local', path: '/w/webshop' },
    { id: 'p-docs', name: 'handbook', kind: 'git' as const, hostId: 'local', path: '/w/handbook' },
    { id: 'p-notes', name: 'notes', kind: 'folder' as const, hostId: 'local', path: '/w/notes' },
    { id: 'p-hidden', name: 'archive', kind: 'git' as const, hostId: 'local', path: '/w/archive', hidden: true }
  ]
}
