// A visual fixture: with SESSIONS_PREVIEW=1, `orca plugin test` writes .orca/preview/preview.html,
// the panel rendered with sample rows (needs you, unread, PRs, working, snoozed) in dark and light,
// to look at in a browser. Otherwise it only checks the sample renders.
import { assert, test } from 'orca/testing'
import { mkdir, writeFile } from 'node:fs/promises'
import { css } from './styles'
import { sampleState } from './sample'
import { menuHtml, stageMenuHtml, renderPanel } from './view'

const now = Date.now()
const state = sampleState(now)
const tasks = state.answer!.tasks

const DARK = '--orca-background:#0a0a0a;--orca-foreground:#ededed;--orca-muted-foreground:#8b8b8b;--orca-accent:#262626;--orca-border:#262626;--orca-input:#333;--orca-popover:#171717;--orca-primary:#ededed;--orca-primary-foreground:#0a0a0a'
const LIGHT = '--orca-background:#ffffff;--orca-foreground:#171717;--orca-muted-foreground:#737373;--orca-accent:#f4f4f5;--orca-border:#e5e5e5;--orca-input:#e5e5e5;--orca-popover:#ffffff;--orca-primary:#171717;--orca-primary-foreground:#ffffff'

function frame(dark: boolean): string {
  const doc = `<!doctype html><html class="${dark ? 'dark' : 'light'}"><head><style>:root{${dark ? DARK : LIGHT};--orca-radius:8px;--orca-font-sans:-apple-system,BlinkMacSystemFont,system-ui,sans-serif;--orca-font-mono:ui-monospace,Menlo,monospace}${css}</style></head><body><main>${renderPanel(state, now)}</main><div class="menu" style="position:static;margin:8px">${stageMenuHtml(tasks[2]!, state.stages[tasks[2]!.id]!, state.statuses)}</div><div class="menu" style="position:static;margin:8px">${menuHtml(tasks[2]!, now, undefined, null, null, state.stages[tasks[2]!.id] ?? null, state.statuses)}</div></body></html>`
  return `<iframe style="width:340px;height:900px;border:0;margin:8px;vertical-align:top" srcdoc="${doc.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`
}

test('the preview sample renders', async () => {
  const html = renderPanel(state, now)
  assert.match(html, /attn-needs/)
  if (!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SESSIONS_PREVIEW) return
  await mkdir('.orca/preview', { recursive: true })
  await writeFile('.orca/preview/preview.html', `<!doctype html><body style="margin:0;background:#3a3a3a">${frame(true)}${frame(false)}</body>`)
})
