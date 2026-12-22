// The panel's CSS. Colours come from Orca's --orca-* theme variables; the status hues are the only
// fixed colours, mixed with the theme so they sit right in light and dark.
export const css = String.raw`
:root {
  --amber: #f59e0b;
  --green: #22c55e;
  --blue: #3b82f6;
  --fg: var(--orca-foreground, #e5e5e5);
  --muted: var(--orca-muted-foreground, #8a8a8a);
  --line: var(--orca-border, rgba(127,127,127,.2));
  --purple: #a371f7;
  --teal: #2dd4bf;
  --red: #f85149;
  /* Orca's native sidebars are a step lighter than the canvas; --orca-muted is the closest theme colour. */
  --bg: var(--orca-muted, var(--orca-background, #111));
  /* Solid, so the dot's ring on the avatar matches the row behind it. */
  --hover: color-mix(in srgb, var(--orca-accent, #333) 75%, var(--bg));
  --row-bg: var(--bg);
  --radius: var(--orca-radius, 8px);
}
html.light { --amber: #d97706; --green: #16a34a; --blue: #2563eb; --purple: #8250df; --red: #cf222e; --teal: #0f9488; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); overflow-x: hidden; }
body {
  font: 13px/1.35 var(--orca-font-sans, system-ui, -apple-system, sans-serif);
  color: var(--fg);
  -webkit-font-smoothing: antialiased;
  padding: 6px 6px 24px;
  user-select: none;
}
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.icon { width: 14px; height: 14px; flex: none; }

/* Header */
.top { display: flex; align-items: center; justify-content: space-between; padding: 4px 6px 8px; }
.title { font-size: 13px; font-weight: 600; letter-spacing: .01em; display: flex; align-items: center; gap: 6px; }
.count {
  font-size: 10.5px; font-weight: 500; color: var(--muted); font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--muted) 14%, transparent); border-radius: 999px; padding: 1px 6px;
}
.icon-btn { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; color: var(--muted); }
.icon-btn:hover { background: var(--hover); color: var(--fg); }
.icon-btn.spinning { color: var(--blue); background: color-mix(in srgb, var(--blue) 14%, transparent); cursor: progress; }
.icon-btn.spinning .icon { animation: spin .8s linear infinite; }

/* Shelves */
.shelf + .shelf { margin-top: 10px; }
.shelf-h {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border-radius: 6px;
  font-size: 10.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted);
}
.shelf-h.toggle:hover { color: var(--fg); background: var(--hover); }
.shelf-h .chevron { width: 12px; height: 12px; transition: transform .15s ease; }
.shelf-h.open .chevron { transform: rotate(90deg); }
.shelf-h .count { text-transform: none; letter-spacing: 0; }
.rows { display: flex; flex-direction: column; gap: 1px; margin-top: 2px; }
.working .rows, .snoozed .rows { padding-left: 4px; border-left: 1px solid var(--line); margin-left: 11px; }

/* Rows */
.row {
  position: relative; display: flex; align-items: center; gap: 9px; padding: 7px 6px 7px 8px;
  border-radius: var(--radius); cursor: pointer; outline: none; transition: background .12s ease;
}
.row { --row-bg: var(--bg); background: var(--row-bg); }
.row:hover, .row.menu-open { --row-bg: var(--hover); }
.row:focus-visible { box-shadow: 0 0 0 1.5px var(--orca-ring, var(--blue)) inset; }
.row.current {
  --row-bg: color-mix(in srgb, var(--orca-accent, #333) 35%, var(--bg));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fg) 12%, transparent);
}
.row.current:hover { --row-bg: var(--hover); }
.row.current .name { color: var(--fg); }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.line1, .line2 { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.row:not(.unread) .name { color: color-mix(in srgb, var(--fg) 82%, transparent); }
.row.unread .name { font-weight: 600; color: var(--fg); }
.line2 { font-size: 11.5px; color: var(--muted); }
.meta { display: flex; align-items: center; gap: 6px; min-width: min(40%, 96px); flex: 1 1 auto; overflow: hidden; }
/* The project name takes the room it needs; a branch next to it gives way first. */
.project { white-space: nowrap; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.sep { opacity: .5; flex: none; }
.branch { display: inline-flex; align-items: center; gap: 3px; min-width: 0; flex: 0 100 auto; font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; }
.branch .icon { width: 11px; height: 11px; opacity: .7; }
.branch-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.aside { position: relative; flex: none; display: flex; align-items: center; justify-content: flex-end; min-width: 28px; height: 22px; }
.time { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; transition: opacity .1s; }
.time.live { color: var(--blue); }
.wake { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--muted); white-space: nowrap; }
.wake .icon { width: 11px; height: 11px; }
.more {
  position: absolute; right: -2px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px;
  display: grid; place-items: center; border-radius: 6px; color: var(--muted); opacity: 0; transition: opacity .1s;
}
.more:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 10%, transparent); }
.row:hover .more, .row:focus-within .more, .row.menu-open .more { opacity: 1; }
.row:hover .aside > :not(.more), .row:focus-within .aside > :not(.more), .row.menu-open .aside > :not(.more) { opacity: 0; }

/* Compact (Working shelf) */
.row.compact { padding-top: 5px; padding-bottom: 5px; }
.row.compact .name { font-weight: 500; }
.row.compact .project { font-size: 11px; color: var(--muted); }

/* Project avatar with the status dot on its corner */
.hue-0 { --h: 4; } .hue-1 { --h: 28; } .hue-2 { --h: 45; } .hue-3 { --h: 90; } .hue-4 { --h: 145; } .hue-5 { --h: 172; }
.hue-6 { --h: 195; } .hue-7 { --h: 215; } .hue-8 { --h: 245; } .hue-9 { --h: 275; } .hue-10 { --h: 305; } .hue-11 { --h: 335; }
.hue-none { --h: 220; --s: 8%; }
.lead { position: relative; flex: none; width: 22px; height: 22px; }
.avatar {
  width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; overflow: hidden;
  background: linear-gradient(135deg, hsl(var(--h) var(--s, 70%) 55%), hsl(calc(var(--h) + 25) var(--s, 65%) 42%));
}
.avatar.has-icon { background: #fff; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
.avatar img { width: 16px; height: 16px; object-fit: contain; }
.avatar.bleed img { width: 100%; height: 100%; object-fit: cover; }
.row.compact .avatar:not(.bleed) img { width: 12px; height: 12px; }
.letter { font-size: 11px; font-weight: 700; color: #fff; text-shadow: 0 1px 1px rgba(0,0,0,.25); }
.project { color: hsl(var(--h) var(--s, 65%) 70%); }
html.light .project { color: hsl(var(--h) var(--s, 60%) 36%); }
.row.compact .lead, .row.compact .avatar { width: 16px; height: 16px; border-radius: 4px; }
.row.compact .letter { font-size: 9px; }

.dot {
  position: absolute; right: -3px; bottom: -3px; width: 9px; height: 9px; border-radius: 50%;
  box-shadow: 0 0 0 2px var(--row-bg); display: none;
}
.dot-done .dot { display: block; background: color-mix(in srgb, var(--green) 60%, var(--bg)); }
.dot-unread .dot { display: block; background: var(--blue); }
.dot-needs .dot { display: block; background: var(--amber); }
.dot-needs .dot { animation: glow 1.8s ease-in-out infinite; }
@keyframes glow {
  0%, 100% { box-shadow: 0 0 0 2px var(--row-bg), 0 0 0 2px color-mix(in srgb, var(--amber) 0%, transparent); }
  50% { box-shadow: 0 0 0 2px var(--row-bg), 0 0 0 5px color-mix(in srgb, var(--amber) 35%, transparent); }
}
.dot-working .dot {
  display: block; background: var(--row-bg); border: 2px solid color-mix(in srgb, var(--blue) 30%, var(--bg));
  border-top-color: var(--blue); animation: spin .8s linear infinite;
}
/* Needs attention: soft cards in the status colour */
.cards { gap: 6px; }
.row.attn {
  --row-bg: color-mix(in srgb, var(--attn) 15%, var(--bg));
  padding: 9px 8px 9px 9px; border-radius: calc(var(--radius) + 2px);
  background: linear-gradient(100deg, var(--row-bg) 0%, color-mix(in srgb, var(--attn) 5%, var(--bg)) 75%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--attn) 26%, transparent);
}
.row.attn:hover, .row.attn.menu-open {
  --row-bg: color-mix(in srgb, var(--attn) 22%, var(--bg));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--attn) 40%, transparent);
}
.row.attn .name { color: var(--fg); font-weight: 600; }
.row.attn .dot { background: var(--attn); }
.row.attn .time { color: var(--attn); font-weight: 600; }
.attn-needs { --attn: var(--amber); }
.attn-done { --attn: var(--green); }
.inbox .shelf-h .count { color: var(--fg); }

/* Quieter rows for the rest */
.active .row:not(.current) .name { color: color-mix(in srgb, var(--fg) 78%, transparent); }
.active .row:not(.current) .avatar { opacity: .85; }

/* Working: an indeterminate progress line under the row */
.row.dot-working.compact::after {
  content: ''; position: absolute; left: 30px; right: 8px; bottom: 1px; height: 1.5px; border-radius: 2px;
  background: linear-gradient(90deg, transparent, var(--blue), transparent); background-size: 40% 100%; background-repeat: no-repeat;
  animation: sweep 1.6s ease-in-out infinite; opacity: .7;
}
@keyframes sweep { from { background-position: -40% 0; } to { background-position: 140% 0; } }


/* Jira ticket: key and status, coloured by To Do / In Progress / Done */
.jira {
  flex: 0 1 auto; min-width: 0; display: inline-flex; align-items: center; gap: 4px; height: 17px; padding: 0 6px 0 4px; margin-left: auto;
  border-radius: 999px; font-size: 10.5px; font-weight: 600; cursor: pointer; max-width: 50%;
  color: var(--jira); background: color-mix(in srgb, var(--jira) 14%, transparent);
}
.jira:hover { background: color-mix(in srgb, var(--jira) 26%, transparent); }
.jira .icon { width: 11px; height: 11px; flex: none; }
.jira-key { flex: none; font-variant-numeric: tabular-nums; }
.jira-status { font-weight: 500; opacity: .85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.jira-status::before { content: '·'; margin-right: 4px; opacity: .6; }
.jira-todo, .jira-unknown { --jira: var(--muted); }
.jira-progress { --jira: var(--blue); }
.jira-done { --jira: var(--green); }
.jira + .gits, .jira + .ports, .jira + .pr { margin-left: 6px; }

/* Git pill: uncommitted, not pushed, behind, each in its own colour */
.gits {
  flex: none; display: inline-flex; align-items: center; gap: 6px; height: 17px; padding: 0 6px; margin-left: auto;
  border-radius: 999px; font-size: 10.5px; font-weight: 600; font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--muted) 16%, transparent);
}
.gits > .icon { width: 11px; height: 11px; color: var(--muted); margin-right: -2px; }
.git { display: inline-flex; align-items: center; gap: 2px; }
.git .icon { width: 10px; height: 10px; stroke-width: 2.5; }
.git-dirty { color: var(--amber); }
.git-dirty i { width: 6px; height: 6px; border-radius: 50%; background: var(--amber); margin-right: 1px; }
.git-ahead { color: var(--blue); }
.git-behind { color: var(--red); }
.gits + .ports, .gits + .pr { margin-left: 6px; }
.row.compact .gits { margin-left: 6px; }

/* Portless badge: opens the Portless URLs panel */
.ports {
  flex: none; display: inline-flex; align-items: center; gap: 3px; height: 17px; padding: 0 5px 0 4px; margin-left: auto;
  border-radius: 999px; font-size: 10.5px; font-weight: 600; font-variant-numeric: tabular-nums; cursor: pointer;
  color: var(--teal); background: color-mix(in srgb, var(--teal) 14%, transparent);
}
.ports:hover { background: color-mix(in srgb, var(--teal) 26%, transparent); }
.ports .icon { width: 11px; height: 11px; }
.ports + .pr { margin-left: 4px; }
.row.compact .ports { margin-left: 6px; }

/* PR badge */
.pr {
  flex: none; display: inline-flex; align-items: center; gap: 3px; height: 17px; padding: 0 5px 0 4px; margin-left: auto;
  border-radius: 999px; font-size: 10.5px; font-weight: 600; font-variant-numeric: tabular-nums;
  color: var(--pr); background: color-mix(in srgb, var(--pr) 15%, transparent); cursor: pointer;
}
.pr:hover { background: color-mix(in srgb, var(--pr) 26%, transparent); }
.pr .icon { width: 11px; height: 11px; }
.pr-open { --pr: var(--green); }
.pr-draft { --pr: var(--muted); }
.pr-merged { --pr: var(--purple); }
.pr-closed { --pr: var(--red); }
.checks, .review { display: inline-grid; place-items: center; margin-left: 1px; }
.checks .icon, .review .icon { width: 10px; height: 10px; stroke-width: 3; }
.checks-passing { color: var(--green); }
.checks-failing { color: var(--red); }
.checks-pending i { width: 6px; height: 6px; border-radius: 50%; background: var(--amber); animation: fade .8s ease-in-out infinite alternate; }
.review-approved { color: var(--green); }
.review-changes { color: var(--red); }
.review .icon { stroke-width: 2.5; }
.row.compact .pr { margin-left: 6px; }

.kind { display: inline-flex; align-items: center; gap: 4px; color: var(--muted); white-space: nowrap; }
.kind .icon { width: 11px; height: 11px; }
.line2 .kind[class*="hue-"] { color: hsl(var(--h) var(--s, 65%) 70%); }
html.light .line2 .kind[class*="hue-"] { color: hsl(var(--h) var(--s, 60%) 36%); }
.row.compact .kind { margin-left: 2px; opacity: .8; }
.home .rows { padding-left: 4px; border-left: 1px solid var(--line); margin-left: 11px; }
.home .row .name { color: color-mix(in srgb, var(--fg) 75%, transparent); }
.send-back .icon { color: var(--blue); }
.mi.url .icon { color: var(--teal); width: 12px; height: 12px; }
.mi.url > span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mi.main-route > span:first-of-type { color: var(--teal); font-weight: 600; }
.menu-title .prefix { color: var(--muted); font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; }
.wake.forever { color: color-mix(in srgb, var(--muted) 80%, transparent); }

/* Pills */
.pill {
  flex: none; font-size: 10px; font-weight: 600; line-height: 16px; padding: 0 6px; border-radius: 999px; white-space: nowrap;
}
.tone-warning { color: #1f1300; background: var(--amber); }
.row.attn .pill { box-shadow: 0 0 0 1px color-mix(in srgb, var(--attn) 30%, transparent); }
.tone-success { color: var(--green); background: color-mix(in srgb, var(--green) 24%, transparent); }
.tone-accent { color: var(--blue); background: color-mix(in srgb, var(--blue) 15%, transparent); }
.tone-neutral { color: var(--muted); background: color-mix(in srgb, var(--muted) 14%, transparent); }

/* Orca board status, a suggestion from the PR, and the note */
.stage {
  flex: none; font-size: 10px; font-weight: 600; line-height: 14px; padding: 0 6px; border-radius: 999px; white-space: nowrap;
  color: var(--stage); border: 1px solid color-mix(in srgb, var(--stage) 45%, transparent);
  background: color-mix(in srgb, var(--stage) 10%, transparent);
}
.stage, .chip { display: inline-flex; align-items: center; gap: 4px; }
.stage .stage-icon { width: 10px; height: 10px; flex: none; }
.chip .stage-icon { width: 11px; height: 11px; flex: none; }
button.stage:not(.stage-suggest) { cursor: pointer; }
button.stage:not(.stage-suggest):hover { background: color-mix(in srgb, var(--stage) 20%, transparent); }
.stage-mi > .stage-icon { color: var(--stage); width: 13px; height: 13px; flex: none; }
.stage-mi > .icon:last-child:not(.stage-icon) { color: var(--muted); width: 13px; height: 13px; }
.stage-mi.on > span { color: var(--stage); font-weight: 600; }
.stage-suggest { border-style: dashed; background: transparent; opacity: .75; cursor: pointer; }
.stage-suggest:hover { opacity: 1; background: color-mix(in srgb, var(--stage) 14%, transparent); }
.task-note {
  display: flex; align-items: center; gap: 5px; min-width: 0; margin-top: 3px;
  font-size: 11px; color: color-mix(in srgb, var(--fg) 70%, transparent);
}
.task-note > .icon { flex: none; width: 11px; height: 11px; color: var(--muted); }
.note-clear {
  flex: none; display: grid; place-items: center; width: 16px; height: 16px; border-radius: 4px; color: var(--muted); opacity: 0;
}
.row:hover .note-clear, .note-clear:focus-visible { opacity: 1; }
.note-clear:hover { color: var(--fg); background: var(--hover); }
.note-clear .icon { width: 11px; height: 11px; }
.btn.ghost { background: transparent; color: var(--muted); border: 1px solid var(--line); }
.btn.ghost:hover { color: var(--fg); filter: none; }
.note-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.stage-chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 6px 4px; }
.chip {
  font-size: 11px; font-weight: 500; line-height: 20px; padding: 0 8px; border-radius: 999px; color: var(--muted);
  border: 1px solid var(--line);
}
.chip:hover { color: var(--stage); border-color: color-mix(in srgb, var(--stage) 50%, transparent); }
.chip.on { color: var(--stage); border-color: color-mix(in srgb, var(--stage) 55%, transparent); background: color-mix(in srgb, var(--stage) 14%, transparent); }

/* Empty, error, loading */
.empty { display: flex; align-items: center; gap: 8px; padding: 10px 8px; color: var(--muted); font-size: 12px; }
.empty .icon { color: var(--green); }
.error {
  margin: 0 4px 8px; padding: 8px 10px; border-radius: var(--radius); font-size: 12px;
  color: var(--orca-destructive, #ef4444); background: color-mix(in srgb, var(--orca-destructive, #ef4444) 12%, transparent);
}
.note { margin: 12px 8px 0; font-size: 11px; color: var(--muted); }
.skeleton { display: flex; flex-direction: column; gap: 10px; padding: 8px; }
.skeleton i { display: block; height: 30px; border-radius: var(--radius); background: color-mix(in srgb, var(--muted) 12%, transparent); animation: fade 1.2s ease-in-out infinite alternate; }

/* Snooze popover */
.menu {
  position: fixed; z-index: 10; width: 280px; max-width: calc(100vw - 12px); padding: 4px; border-radius: calc(var(--radius) + 2px);
  background: var(--orca-popover, #1f1f1f); color: var(--orca-popover-foreground, var(--fg));
  border: 1px solid var(--line); box-shadow: 0 10px 30px rgba(0,0,0,.35), 0 2px 6px rgba(0,0,0,.2);
  animation: pop .12s ease-out; user-select: none;
}
.menu-title { display: flex; align-items: center; gap: 6px; padding: 6px 8px 6px; font-size: 11px; color: var(--muted); }
.menu-title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.menu-title b { color: var(--orca-popover-foreground, var(--fg)); font-weight: 600; }
.mi {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border-radius: 6px; font-size: 12.5px; text-align: left;
}
.mi:hover, .mi:focus-visible { background: var(--hover); outline: none; }
.mi > span:first-of-type { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mi .hint { flex: none; white-space: nowrap; color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.menu-sep { height: 1px; margin: 4px 2px; background: var(--line); }
.custom { display: flex; gap: 6px; padding: 4px; }
.custom input {
  flex: 1; min-width: 0; font: inherit; font-size: 12px; color: inherit; color-scheme: light dark;
  background: color-mix(in srgb, var(--muted) 10%, transparent); border: 1px solid var(--orca-input, var(--line));
  border-radius: 6px; padding: 4px 6px;
}
.custom input:focus { outline: none; border-color: var(--orca-ring, var(--blue)); }
.btn {
  flex: none; font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 6px;
  background: var(--orca-primary, var(--fg)); color: var(--orca-primary-foreground, #000);
}
.btn:hover { filter: brightness(1.08); }
.menu-err { padding: 2px 8px 6px; font-size: 11px; color: var(--orca-destructive, #ef4444); }
.wake-now .icon { color: var(--amber); }

@keyframes spin { to { transform: rotate(360deg); } }
@keyframes pulse { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }
@keyframes fade { from { opacity: .5; } to { opacity: 1; } }
@keyframes pop { from { opacity: 0; transform: translateY(-3px) scale(.98); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`
