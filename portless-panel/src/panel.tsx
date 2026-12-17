// Portless URLs: the focused workspace's portless routes, refreshed every 5 s while visible.
import {
  atom,
  Badge,
  Button,
  Callout,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  on,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  shell,
  Spinner,
  Stack,
  Switch,
  Text,
  type PanelContext
} from 'orca'
import { mainFirst, shortenHostnames } from './match'
import type { Route, RoutesAnswer } from './protocol'

const REFRESH_MS = 5000

const answer = atom<RoutesAnswer | null>(null)
const loading = atom(false)
const requestError = atom<string | null>(null)
/** Focused workspace from `workspace.changed`; undefined until the first event. */
const focus = atom<{ id: string | null; name: string } | undefined>(undefined)
const showAll = atom('showAll', false, { persist: 'plugin' })

/** True while a dev.start request is in flight; both buttons are disabled meanwhile. */
const starting = atom(false)
const startError = atom<string | null>(null)

let seq = 0

async function refresh(): Promise<void> {
  const mine = ++seq
  set(loading, true)
  try {
    const result = await plugin.request('routes.get', { workspaceId: read(focus)?.id ?? null })
    if (mine !== seq) return
    set(answer, result)
    set(requestError, null)
  } catch (e) {
    if (mine !== seq) return
    set(requestError, (e as Error).message || String(e))
  } finally {
    if (mine === seq) set(loading, false)
  }
}

/** Opens the "dev" terminal for the workspace. Called only from a button press. */
async function startDev(workspaceId: string): Promise<void> {
  if (read(starting)) return
  set(starting, true)
  set(startError, null)
  try {
    await plugin.request('dev.start', { workspaceId })
  } catch (e) {
    set(startError, (e as Error).message || String(e))
  } finally {
    set(starting, false)
  }
  void refresh()
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    on('workspace.changed', ({ context }) => {
      const next = { id: context?.workspaceId ?? null, name: context?.displayName ?? '' }
      const prev = read(focus)
      set(focus, next)
      if (!prev || prev.id !== next.id) void refresh()
    })
  )
  // The first workspace.changed normally arrives at once; refresh anyway in case it does not.
  void refresh()
  const timer = setInterval(() => {
    if (read(ctx.visible) && !read(loading)) void refresh()
  }, REFRESH_MS)
  // unref: a test runner (Node) should not wait on this timer; Orca's frame has no unref.
  ;(timer as unknown as { unref?: () => void }).unref?.()
  ctx.signal.addEventListener('abort', () => clearInterval(timer))
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
}

function open(url: string): void {
  void shell.openExternal(url)
}

function RouteList({ routes: sorted, label }: { routes: Route[]; label: string }) {
  const { routes, hasMain } = mainFirst(sorted)
  const { prefix, names } = shortenHostnames(routes.map((r) => r.hostname))
  return (
    <Stack gap="xs">
      {prefix ? (
        <Text muted size="xs" truncate>
          {prefix}.*
        </Text>
      ) : null}
      <List label={label}>
        {routes.map((r, i) => {
          const name = names[i] || r.hostname
          const port = `→ localhost:${r.port}`
          const uptime = r.registeredAt ? (
            <Text muted size="xs">
              up <RelativeTime at={r.registeredAt} format="duration" />
            </Text>
          ) : (
            <Text muted size="xs">
              alias
            </Text>
          )
          // The main route: its hostname in semibold and the success hue (--status-success; primary is near the foreground).
          if (hasMain && i === 0) {
            return (
              <ListItem key={r.url} icon="globe" onPress={() => open(r.url)}>
                <Text size="sm" weight="semibold" tone="success" truncate>
                  {name}
                </Text>
                <Text muted size="xs" truncate>
                  {port}
                </Text>
                {uptime}
              </ListItem>
            )
          }
          return (
            <ListItem key={r.url} icon="globe" title={name} description={port} onPress={() => open(r.url)}>
              {uptime}
            </ListItem>
          )
        })}
      </List>
    </Stack>
  )
}

function AllRoutes({ data }: { data: RoutesAnswer }) {
  if (data.groups.length === 0) return <Text muted>portless has no routes.</Text>
  return (
    <Stack gap="md">
      {data.groups.map((g) => (
        <Stack gap="xs" key={g.key}>
          <Row justify="between" gap="xs">
            <Text weight="semibold" truncate>
              {g.label}
            </Text>
            <Badge tone={g.key === 'ws:' + data.workspace?.id ? 'accent' : 'neutral'}>{String(g.routes.length)}</Badge>
          </Row>
          {g.detail ? (
            <Text muted size="xs" truncate>
              {g.detail}
            </Text>
          ) : null}
          <RouteList routes={g.routes} label={g.label} />
        </Stack>
      ))}
    </Stack>
  )
}

export default function Panel() {
  const data = read(answer)
  const busy = read(loading)
  const failed = read(requestError)
  const all = read(showAll)
  const ws = read(focus)
  const title = data?.workspace?.name || ws?.name || 'No workspace'
  const wsId = data && !data.error ? (data.workspace?.id ?? null) : null
  const inFlight = read(starting)
  const startFailed = read(startError)
  const hasRoutes = !!data && data.routes.length > 0

  return (
    <Stack gap="md">
      <Row justify="between" gap="xs">
        <Heading level={2}>{title}</Heading>
        <Row gap="xs">
          {busy ? <Spinner label="Refreshing" labelHidden /> : null}
          {wsId && hasRoutes ? (
            <Button
              size="sm"
              variant="ghost"
              icon="terminal"
              tooltip="Run dev.sh in a new terminal"
              disabled={inFlight}
              onPress={() => startDev(wsId)}
            >
              Restart
            </Button>
          ) : null}
          <IconButton icon="refresh" label="Refresh" tooltip="Refresh now" variant="ghost" onPress={refresh} />
        </Row>
      </Row>

      {failed ? (
        <Callout tone="danger" title="Worker did not answer">
          <Text>{failed}</Text>
        </Callout>
      ) : null}

      {startFailed ? (
        <Callout tone="danger" title="Could not start dev">
          <Text>{startFailed}</Text>
        </Callout>
      ) : null}

      {data?.error ? (
        <Callout
          tone={data.error.kind === 'missing' ? 'warning' : 'danger'}
          title={data.error.kind === 'missing' ? 'portless not found' : 'portless failed'}
        >
          <Text>{data.error.message}</Text>
        </Callout>
      ) : null}

      {!data && !failed ? <Spinner label="Loading routes" /> : null}

      {data && !data.error ? (
        all ? null : data.routes.length > 0 ? (
          <RouteList routes={data.routes} label="Routes for this workspace" />
        ) : (
          <EmptyState
            icon="globe"
            title="No portless routes for this workspace"
            description={data.workspace ? undefined : 'Orca has no local folder for the focused workspace.'}
          >
            {wsId ? (
              <Button icon="play" tooltip="Run dev.sh in a new terminal" disabled={inFlight} onPress={() => startDev(wsId)}>
                Start
              </Button>
            ) : null}
          </EmptyState>
        )
      ) : null}

      {data && !data.error ? (
        <Switch label="Show all" checked={all} onChange={(v) => set(showAll, v)} />
      ) : null}

      {data && !data.error && all ? <AllRoutes data={data} /> : null}
    </Stack>
  )
}
