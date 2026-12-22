import { assert, test } from 'orca/testing'
import type { Task } from './protocol'
import { DEFAULT_STATUSES, FOREVER } from './protocol'
import { ago, branchLabel, dotKind, esc, gitHtml, jiraHtml, hue, menuHtml, portsMenuHtml, prHtml, renderPanel, stageMenuHtml, type ViewState } from './view'

const NOW = new Date(2026, 11, 17, 16, 30).getTime()
const MIN = 60_000

const t = (id: string, over: Partial<Task> = {}): Task => ({
  id, kind: 'worktree', name: id, project: 'webshop', projectId: 'p', branch: null, state: 'inactive', unread: false, lastActivityAt: NOW - 5 * MIN, ...over
})

function view(tasks: Task[], over: Partial<ViewState> = {}): ViewState {
  return {
    answer: { tasks, snoozes: {}, sentBack: {}, currentId: null, truncated: false, fetchedAt: NOW },
    error: null, loading: false, snoozes: {}, sentBack: {}, tracker: {}, workingOpen: true, snoozedOpen: false, mainsOpen: false, currentId: null, menuFor: null, icons: {}, groups: {}, prs: {}, ports: {}, git: {}, jira: {}, prError: null, stages: {}, stagePicked: {}, statuses: DEFAULT_STATUSES,
    ...over
  }
}

test('relative times', () => {
  assert.equal(ago(NOW - 10_000, NOW), 'now')
  assert.equal(ago(NOW - 4 * MIN, NOW), '4m')
  assert.equal(ago(NOW - 6 * 60 * MIN, NOW), '6h')
  assert.equal(ago(NOW - 2 * 24 * 60 * MIN, NOW), '2d')
  assert.equal(ago(NOW - 21 * 24 * 60 * MIN, NOW), '3w')
})

test('the branch is hidden when it only repeats the name', () => {
  assert.equal(branchLabel({ name: 'Fix Google Analytics events', branch: 'me/Fix-Google-Analytics-events' }), null)
  assert.equal(branchLabel({ name: 'AC-101 Extend refund flow to handle unpaid orders', branch: 'me/ac-101-extend-refund-flow-to-ha' }), null)
  assert.equal(branchLabel({ name: 'Feature task 432b', branch: 'feature/globex-resume-booking' }), 'feature/globex-resume-booking')
  assert.equal(branchLabel({ name: 'x', branch: null }), null)
})

test('status dots', () => {
  assert.equal(dotKind({ state: 'permission', unread: true }), 'needs')
  assert.equal(dotKind({ state: 'working', unread: false }), 'working')
  assert.equal(dotKind({ state: 'done', unread: true }), 'unread')
  assert.equal(dotKind({ state: 'done', unread: false }), 'done')
  assert.equal(dotKind({ state: 'inactive', unread: false }), 'off')
  assert.equal(dotKind({ state: 'active', unread: false }), 'off', 'an idle open session shows no dot')
})

test('renders shelves: Active rows with pills, Working folded, Snoozed collapsed', () => {
  const tasks = [
    t('needs', { state: 'permission', unread: true, lastActivityAt: NOW - MIN }),
    t('busy', { state: 'working' }),
    t('later', {}),
    t('quiet', { lastActivityAt: NOW - 60 * MIN })
  ]
  const html = renderPanel(view(tasks, { snoozes: { later: NOW + 60 * MIN } }), NOW)
  assert.match(html, /<span class="shelf-label">Needs attention<\/span><span class="count">1<\/span>/)
  assert.match(html, /<span class="shelf-label">Active<\/span><span class="count">1<\/span>/)
  assert.ok(html.indexOf('data-open="needs"') < html.indexOf('data-open="quiet"'))
  assert.match(html, /Needs you/)
  assert.match(html, /row dot-working compact/)
  assert.match(html, /data-toggle="snoozed" aria-expanded="false"/)
  assert.ok(!html.includes('data-open="later"'), 'snoozed rows stay folded')
  const open = renderPanel(view(tasks, { snoozes: { later: NOW + 60 * MIN }, snoozedOpen: true }), NOW)
  assert.match(open, /data-open="later"[\s\S]*Today 17:30/)
})

test('an empty Active shelf says so; text is escaped', () => {
  assert.match(renderPanel(view([]), NOW), /All clear/)
  assert.equal(esc('<b>&"'), '&lt;b&gt;&amp;&quot;')
  assert.match(renderPanel(view([t('<script>')]), NOW), /&lt;script&gt;/)
})

test('loading and error states', () => {
  assert.match(renderPanel({ ...view([]), answer: null }, NOW), /skeleton/)
  assert.match(renderPanel({ ...view([]), answer: null, error: 'boom' }, NOW), /role="alert">boom/)
})

test('the snooze menu lists presets, a custom time, and Unsnooze when snoozed', () => {
  const html = menuHtml(t('a'), NOW, undefined, null)
  for (const label of ['1 hour', '3 hours', 'Tomorrow 09:00', 'Next Monday 09:00', 'Next Wednesday 09:00', 'Forever']) assert.ok(html.includes(label), label)
  assert.match(html, /Tomorrow 09:00<\/span><span class="hint">Fri 18 Dec/)
  assert.match(html, /Next Monday 09:00<\/span><span class="hint">Mon 21 Dec/)
  assert.match(html, /type="datetime-local"[^>]*value="2026-12-18T09:00"/)
  assert.ok(!html.includes('Unsnooze'))
  assert.match(menuHtml(t('a'), NOW, NOW + MIN, 'That time has passed.'), /Unsnooze[\s\S]*|That time has passed/)
  assert.match(menuHtml(t('a'), NOW, NOW + MIN, null), /data-unsnooze/)
})

test('PR badge: state colour, checks and review; none without a PR', () => {
  assert.equal(prHtml(undefined), '')
  const html = prHtml({ number: 873, title: 'One URL <per> product', url: 'https://github.com/o/r/pull/873', state: 'open', checks: 'failing', review: 'approved' })
  assert.match(html, /class="pr pr-open" data-pr-url="https:\/\/github.com\/o\/r\/pull\/873"/)
  assert.match(html, /#873/)
  assert.match(html, /checks-failing/)
  assert.match(html, /review-approved/)
  assert.match(html, /title="#873 One URL &lt;per&gt; product · Open · checks failing · approved"/)
})

test('rows show the project avatar (favicon or letter tile) and the PR', () => {
  const task = t('a', { project: 'globex', projectId: 'p-k' })
  const withIcon = renderPanel(view([task], { icons: { 'p-k': { src: 'data:image/png;base64,AAA', bleed: false } }, prs: { a: { number: 9, title: 'x', url: 'u', state: 'merged', checks: null, review: null } } }), NOW)
  assert.match(withIcon, /<img src="data:image\/png;base64,AAA"/)
  assert.match(withIcon, /pr-merged/)
  const letter = renderPanel(view([task]), NOW)
  assert.match(letter, new RegExp(`avatar hue-${hue('globex')}"><span class="letter">G</span>`))
})

test('snooze forever: in the menu, never wakes, labelled Forever', () => {
  assert.match(menuHtml(t('staging'), NOW, undefined, null), new RegExp(`data-snooze="${FOREVER}"[\\s\\S]*Forever`))
  const html = renderPanel(view([t('staging')], { snoozes: { staging: FOREVER }, snoozedOpen: true }), NOW)
  assert.match(html, /wake forever[\s\S]*Forever/)
  assert.match(html, /Active<\/span><span class="count">0/)
})

test('projects in one Orca group share a colour; ungrouped ones are neutral', () => {
  const a = t('a', { project: 'acme-shop', projectId: 'p1' })
  const b = t('b', { project: 'globex', projectId: 'p2' })
  const c = t('c', { project: 'loose', projectId: 'p3' })
  const html = renderPanel(view([a, b, c], { groups: { p1: 'retainers', p2: 'retainers', p3: null } }), NOW)
  const cls = `hue-${hue('retainers')}`
  assert.match(html, new RegExp(`project ${cls}">acme-shop`))
  assert.match(html, new RegExp(`project ${cls}">globex`))
  assert.match(html, /project hue-none">loose/)
})

test('rows that want you are highlighted in their own group', () => {
  const html = renderPanel(view([t('n', { state: 'permission' }), t('d', { state: 'inactive', unread: true }), t('q', {})]), NOW)
  assert.match(html, /row dot-needs attn attn-needs/)
  assert.match(html, /row dot-unread attn attn-done/)
  assert.ok(!/data-open="q"[^>]*attn/.test(html) && !/attn[^"]*" role="button" tabindex="0" data-open="q"/.test(html))
  assert.match(html, /Needs attention<\/span><span class="count">2/)
  assert.ok(html.indexOf('attn-done') < html.indexOf('data-open="q"'), 'attention rows come first')
})

test('main threads read as their project in their own section; quiet bots are hidden', () => {
  const old = NOW - 3 * 24 * 60 * MIN
  const html = renderPanel(
    view(
      [
        t('main', { kind: 'main', project: 'acme-shop', projectId: 'p', branch: 'main', lastActivityAt: old }),
        t('Organizer', { kind: 'bot', project: null, projectId: null, lastActivityAt: old }),
        t('main-2', { kind: 'main', project: 'initech', projectId: 'b', branch: 'main', lastActivityAt: NOW - MIN })
      ],
      { mainsOpen: true }
    ),
    NOW
  )
  assert.match(html, /data-toggle="mains" aria-expanded="true"[\s\S]*Main threads<\/span><span class="count">1/)
  assert.ok(!html.includes('data-toggle="bots"'), 'no Bots section')
  assert.match(html, /title="acme-shop">acme-shop</, 'a main thread is titled by its project')
  assert.ok(!html.includes('data-open="Organizer"'), 'a quiet bot is not shown')
  assert.match(html, /Active<\/span><span class="count">1[\s\S]*title="initech">initech/, 'a main thread touched today is on Active')
})

test('the menu offers Send back only when asked to', () => {
  assert.match(menuHtml(t('m', { kind: 'main', project: 'x' }), NOW, undefined, null, 'Send back to Main threads'), /data-send-back>[\s\S]*Send back to Main threads/)
  assert.ok(!menuHtml(t('m'), NOW, undefined, null).includes('data-send-back'))
})

test('a task with portless URLs shows a globe badge', () => {
  const routes = [{ hostname: 'a.shop.localhost', url: 'https://a.shop.localhost', port: 4910 }]
  const html = renderPanel(view([t('a'), t('b')], { ports: { a: { count: 1, routes } } }), NOW)
  assert.match(html, /class="ports" data-ports="a" title="1 portless URL"/)
  assert.ok(!html.includes('data-ports="b"'))
})

test('the portless menu lists short names, main route first, and offers the panel', () => {
  const r = (h: string, port: number) => ({ hostname: `${h}.localhost`, url: `https://${h}.localhost`, port })
  const routes = [r('favourites.api.acme', 4716), r('favourites.acme', 4910), r('favourites.studio.acme', 3333)]
  const html = portsMenuHtml(t('Favourites', { project: 'acme-shop' }), { count: 3, routes })
  assert.match(html, /favourites\.\*/, 'the shared prefix is named once')
  assert.ok(html.indexOf('>acme<') < html.indexOf('>api.acme<'), 'main route first')
  assert.match(html, /main-route" role="menuitem" data-url="https:\/\/favourites.acme.localhost"/)
  assert.match(html, /:4716/)
  assert.match(html, /data-ports-panel>[\s\S]*Show in Portless URLs panel/)
})

test('git badges: uncommitted, not pushed, behind; nothing when clean', () => {
  assert.equal(gitHtml({ dirty: 0, unpushed: 0, behind: 0, upstream: true }), '')
  const html = gitHtml({ dirty: 15, unpushed: 2, behind: 35, upstream: true })
  assert.match(html, /git-dirty" title="15 uncommitted changes"><i><\/i>15/)
  assert.match(html, /git-ahead" title="2 commits not pushed"/)
  assert.match(html, /git-behind" title="35 commits behind its upstream, as of the last fetch"/)
  assert.match(gitHtml({ dirty: 0, unpushed: 1, behind: 0, upstream: false }), /1 commit not pushed \(branch never pushed\)/)
})

test('Jira badge: key and status, coloured by category, opens the ticket', () => {
  assert.equal(jiraHtml(undefined), '')
  const html = jiraHtml({ key: 'FH-1121', title: 'Fix Google Analytics events', url: 'https://x.atlassian.net/browse/FH-1121', status: { name: 'Waiting / Staging', category: 'progress' } })
  assert.match(html, /class="jira jira-progress" data-jira-url="https:\/\/x.atlassian.net\/browse\/FH-1121"/)
  assert.match(html, /title="FH-1121 · Fix Google Analytics events · Waiting \/ Staging"/)
  assert.match(html, /jira-key">FH-1121<[\s\S]*jira-status">Waiting \/ Staging/)
  assert.match(jiraHtml({ key: 'KN-290', title: 'KN-290 Refunds', url: 'u', status: null }), /jira-unknown[\s\S]*title="KN-290 · Refunds"/)
})

test('the menu offers to start the dev server, except for bots', () => {
  assert.match(menuHtml(t('a'), NOW, undefined, null), /data-start-dev>[\s\S]*Start dev server/)
  assert.ok(!menuHtml(t('b', { kind: 'bot' }), NOW, undefined, null).includes('data-start-dev'))
})

test('a row shows its Orca status, and suggests one from its PR while the status is the default', () => {
  const tasks = [t('idea'), t('pr'), t('picked'), t('merged')]
  const html = renderPanel(
    view(tasks, {
      stages: {
        idea: { status: 'todo', comment: 'Ask about copy' },
        pr: { status: 'in-progress', comment: '' },
        picked: { status: 'in-progress', comment: '' },
        merged: { status: 'in-progress', comment: '' }
      },
      stagePicked: { picked: NOW },
      prs: {
        pr: { number: 1, title: 'a', url: 'u', state: 'open', checks: null, review: null },
        picked: { number: 2, title: 'b', url: 'u', state: 'open', checks: null, review: null },
        merged: { number: 3, title: 'c', url: 'u', state: 'merged', checks: null, review: null }
      }
    }),
    NOW
  )
  assert.match(html, /class="task-note"><button class="stage" style="--stage:var\(--muted\)" data-stage-menu="idea"[^>]*><svg[\s\S]*?<\/svg>Todo<\/button><span class="note-text"[^>]*>Ask about copy/)
  assert.match(html, /data-stage-suggest="in-review"[^>]*>[\s\S]*?<\/svg>In review\?</)
  assert.match(html, /data-stage-suggest="completed"[^>]*>[\s\S]*?<\/svg>Done\?</)
  assert.equal(html.match(/data-stage-suggest/g)?.length, 2, 'no suggestion once a status was picked by hand')
  assert.ok(!html.includes('>In progress<'), 'the default status has no pill')
})

test('the menu offers Orca\'s statuses, custom ones in their colour, and a note', () => {
  const statuses = [...DEFAULT_STATUSES, { id: 'testing', label: 'Needs testing', color: 'amber', icon: 'timer' }]
  const html = menuHtml(t('a'), NOW, undefined, null, null, { status: 'needs-qa', comment: 'say "hi"' }, statuses)
  assert.match(html, /data-set-stage="todo"><svg[^]*?<\/svg>Todo<[\s\S]*data-set-stage="completed">[\s\S]*?Done<[\s\S]*style="--stage:#f59e0b"[^>]*data-set-stage="testing"><svg[^>]*>[\s\S]*?<circle cx="12" cy="14" r="8"\/><\/svg>Needs testing</)
  assert.match(html, /chip on"[^>]*data-set-stage="needs-qa">[\s\S]*?<\/svg>Needs qa</)
  assert.match(html, /name="note"[^>]*value="say &quot;hi&quot;"/)
  assert.ok(!menuHtml(t('b'), NOW, undefined, null).includes('data-set-stage'))
})

test('a note can be cleared from the row and from the menu', () => {
  const html = renderPanel(view([t('a')], { stages: { a: { status: 'in-progress', comment: 'check Safari' } } }), NOW)
  assert.match(html, /check Safari<\/span><button class="note-clear" data-note-clear/)
  assert.match(menuHtml(t('a'), NOW, undefined, null, null, { status: 'todo', comment: 'x' }, DEFAULT_STATUSES), /data-note-clear>Clear</)
  assert.ok(!menuHtml(t('a'), NOW, undefined, null, null, { status: 'todo', comment: '' }, DEFAULT_STATUSES).includes('data-note-clear'))
})

test('the status pill opens a menu of every Orca status, the current one checked', () => {
  const html = stageMenuHtml(t('a'), { status: 'in-review', comment: '' }, DEFAULT_STATUSES)
  assert.equal(html.match(/data-set-stage=/g)?.length, 4)
  assert.match(html, /class="mi stage-mi on"[^>]*aria-checked="true" data-set-stage="in-review">/)
  assert.match(stageMenuHtml(t('a'), { status: 'gone', comment: '' }, DEFAULT_STATUSES), /data-set-stage="gone"><svg[\s\S]*?<span>Gone</)
})
