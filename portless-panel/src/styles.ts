// The panel's CSS. The base (variables, header, shelves, rows, pills, empty and error states) is the
// Tasks panel's (sessions-panel/src/styles.ts), so the two panels look alike side by side. Colours come
// from Orca's --orca-* theme variables; the status hues are the only fixed colours.
export const css = String.raw`
:root {
  --amber: #f59e0b;
  --green: #22c55e;
  --blue: #3b82f6;
  --teal: #2dd4bf;
  --red: #f85149;
  --fg: var(--orca-foreground, #e5e5e5);
  --muted: var(--orca-muted-foreground, #8a8a8a);
  --line: var(--orca-border, rgba(127,127,127,.2));
  /* Orca's native sidebars are a step lighter than the canvas; --orca-muted is the closest theme colour. */
  --bg: var(--orca-muted, var(--orca-background, #111));
  --hover: color-mix(in srgb, var(--orca-accent, #333) 75%, var(--bg));
  --row-bg: var(--bg);
  --radius: var(--orca-radius, 8px);
  --mono: var(--orca-font-mono, ui-monospace, monospace);
}
html.light { --amber: #d97706; --green: #16a34a; --blue: #2563eb; --red: #cf222e; --teal: #0f9488; }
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
button:disabled { cursor: default; opacity: .5; }
.icon { width: 14px; height: 14px; flex: none; }

/* Header */
.top { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px 8px; }
.title { font-size: 13px; font-weight: 600; letter-spacing: .01em; display: flex; align-items: center; gap: 6px; min-width: 0; }
.title-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.title .icon { color: var(--teal); }
.actions { display: flex; align-items: center; gap: 2px; flex: none; }
.count {
  font-size: 10.5px; font-weight: 500; color: var(--muted); font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--muted) 14%, transparent); border-radius: 999px; padding: 1px 6px;
}
.icon-btn { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; color: var(--muted); }
.icon-btn:not(:disabled):hover { background: var(--hover); color: var(--fg); }
.icon-btn.spinning { color: var(--blue); background: color-mix(in srgb, var(--blue) 14%, transparent); cursor: progress; }
.icon-btn.spinning .icon { animation: spin .8s linear infinite; }

/* Shelves */
.shelf + .shelf { margin-top: 10px; }
.shelf-h {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border-radius: 6px; text-align: left;
  font-size: 10.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted);
}
.shelf-h.toggle:hover { color: var(--fg); background: var(--hover); }
.shelf-h .chevron { width: 12px; height: 12px; transition: transform .15s ease; }
.shelf-h.open .chevron { transform: rotate(90deg); }
.shelf-h .count { text-transform: none; letter-spacing: 0; }
.shelf-h .prefix { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 500; font-family: var(--mono); }
.rows { display: flex; flex-direction: column; gap: 1px; margin-top: 2px; }

/* Show all: one sub-shelf per owner, indented under a guide line like the Tasks panel's Working shelf */
.groups { padding-left: 4px; border-left: 1px solid var(--line); margin: 2px 0 0 11px; }
.group + .group { margin-top: 8px; }
.group-h { display: flex; align-items: center; gap: 6px; padding: 4px 6px 0; min-width: 0; }
.group-name { font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.group.current .group-name { color: var(--teal); }
.group-detail { padding: 0 6px 2px; font-size: 10.5px; color: var(--muted); font-family: var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Rows */
.row {
  position: relative; display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 6px 7px 8px; text-align: left;
  border-radius: var(--radius); cursor: pointer; outline: none; transition: background .12s ease;
  --row-bg: var(--bg); background: var(--row-bg);
}
.row:hover { --row-bg: var(--hover); }
.row:focus-visible { box-shadow: 0 0 0 1.5px var(--orca-ring, var(--blue)) inset; }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.line1, .line2 { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; color: color-mix(in srgb, var(--fg) 82%, transparent); }
.line2 { font-size: 11.5px; color: var(--muted); }
.port { font-family: var(--mono); font-size: 10.5px; white-space: nowrap; }
.aside { flex: none; display: flex; align-items: center; justify-content: flex-end; min-width: 28px; height: 22px; }
.time { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.open-icon { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); color: var(--muted); opacity: 0; transition: opacity .1s; }
.row:hover .open-icon, .row:focus-visible .open-icon { opacity: 1; }
.row:hover .aside, .row:focus-visible .aside { opacity: 0; }

/* The globe tile, where the Tasks panel has its project avatar */
.lead {
  flex: none; width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center;
  color: var(--muted); background: color-mix(in srgb, var(--muted) 12%, transparent);
}
.lead .icon { width: 13px; height: 13px; }
.row.compact { padding-top: 5px; padding-bottom: 5px; }
.row.compact .lead { width: 16px; height: 16px; border-radius: 4px; }
.row.compact .lead .icon { width: 10px; height: 10px; }

/* The main route (fewest labels): teal, like the Tasks panel's portless badge */
.row.main-route .name { color: var(--teal); font-weight: 600; }
.row.main-route .lead { color: var(--teal); background: color-mix(in srgb, var(--teal) 16%, transparent); }
.row.alias .lead { opacity: .6; }

/* Pills */
.pill { flex: none; font-size: 10px; font-weight: 600; line-height: 16px; padding: 0 6px; border-radius: 999px; white-space: nowrap; }
.tone-neutral { color: var(--muted); background: color-mix(in srgb, var(--muted) 14%, transparent); }
.tone-accent { color: var(--teal); background: color-mix(in srgb, var(--teal) 15%, transparent); }

/* Header text button (Restart) */
.text-btn {
  display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 7px; border-radius: 6px;
  font-size: 11.5px; font-weight: 500; color: var(--muted);
}
.text-btn:not(:disabled):hover { background: var(--hover); color: var(--fg); }
.text-btn .icon { width: 12px; height: 12px; }

/* Empty, error, loading */
.empty { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 10px 8px; color: var(--muted); font-size: 12px; }
/* No routes: a row-shaped card with a dashed outline, its Start button on the right */
.empty-card {
  display: flex; align-items: center; gap: 9px; margin-top: 2px; padding: 9px 8px 9px 8px;
  border-radius: var(--radius); border: 1px dashed color-mix(in srgb, var(--muted) 35%, transparent);
  background: color-mix(in srgb, var(--muted) 5%, var(--bg));
}
.empty-card .lead { opacity: .7; }
.empty-title { font-weight: 500; color: color-mix(in srgb, var(--fg) 82%, transparent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.empty-hint { font-size: 11.5px; color: var(--muted); }
.btn.sm { padding: 3px 9px 3px 8px; font-size: 11.5px; }
.empty-card.starting .btn .icon { animation: spin .8s linear infinite; }
.btn {
  display: inline-flex; align-items: center; gap: 5px; flex: none; font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 6px;
  background: var(--orca-primary, var(--fg)); color: var(--orca-primary-foreground, #000);
}
.btn .icon { width: 12px; height: 12px; }
.btn:not(:disabled):hover { filter: brightness(1.08); }
.error {
  margin: 0 4px 8px; padding: 8px 10px; border-radius: var(--radius); font-size: 12px;
  color: var(--orca-destructive, #ef4444); background: color-mix(in srgb, var(--orca-destructive, #ef4444) 12%, transparent);
}
.error b { display: block; font-weight: 600; margin-bottom: 2px; }
.error.warning { color: var(--amber); background: color-mix(in srgb, var(--amber) 12%, transparent); }
.note { margin: 12px 8px 0; font-size: 11px; color: var(--muted); }
.skeleton { display: flex; flex-direction: column; gap: 10px; padding: 8px; }
.skeleton i { display: block; height: 30px; border-radius: var(--radius); background: color-mix(in srgb, var(--muted) 12%, transparent); animation: fade 1.2s ease-in-out infinite alternate; }

@keyframes spin { to { transform: rotate(360deg); } }
@keyframes fade { from { opacity: .5; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`
