// The club map: a read-only page of every team's tasks, behind an unlisted link.
// It is set like a diagram from the site (same type, grain and lion), drawn the way a mind map
// is by hand: each branch runs on as the line under the name it leads to.
import { DAY, crew, isLate, say } from './logic.js';
import { lion } from './logo.js';
import { OPEN, all, one, set, settings, teamsIn } from './store.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STATE = { todo: 'not picked up yet', doing: '', waiting: 'waiting on someone', check: 'being checked', done: 'done' };

export async function mapLink(env, origin) {
  let key = (await one(env, "SELECT value FROM settings WHERE key = 'map_key'"))?.value;
  if (!key) await set(env, 'map_key', key = crypto.randomUUID().replaceAll('-', ''));
  return `${origin}/map/${key}`;
}

function task(env, t, now) {
  const people = crew(t), done = t.status === 'done', late = !done && isLate(t, now), state = late ? 'late' : STATE[t.status];
  const who = people.map((p) => p.name).join(', ') + (t.solo && !done ? ` (${people.filter((p) => p.done).length} of ${people.length} done)` : '');
  return `<li class="${late ? 'late' : esc(t.status)}"><a class="task" href="https://discord.com/channels/${esc(env.GUILD_ID)}/${esc(t.thread)}">
<b class="on">${esc(t.title)}</b><small>${esc(who)}${done ? '' : ` · ${esc(say(t.due))}`}${state ? `<em>${state}</em>` : ''}</small></a></li>`;
}

// Returns null unless the key matches, so a wrong link looks like any other missing page.
export async function mapPage(env, key, now) {
  const s = await settings(env);
  if (!s.map_key || key !== s.map_key) return null;
  const list = await all(env, `SELECT * FROM posts WHERE ${OPEN} OR (status = 'done' AND closed > ?) ORDER BY status = 'done', due LIMIT 300`, now - 7 * DAY);
  const names = Object.fromEntries(list.flatMap((t) => crew(t).map((p) => [p.id, p.name])));
  // shortcut: a lead's name is only known if they're on a listed task, store names in members if leads go missing
  const leads = Object.fromEntries((await all(env, 'SELECT * FROM leads')).map((l) => [l.team, names[l.lead]]));
  // A team whose tag is gone (renamed or merged) keeps its branch until its last task closes.
  const of = (t) => t.team ?? 'Other', teams = [...new Set([...teamsIn(s), ...list.map(of).sort()])];
  const open = list.filter((t) => t.status !== 'done'), late = open.filter((t) => isLate(t, now)).length;

  // Each team goes on whichever side of the middle is shorter so far.
  const sides = [[], []], tall = [0, 0];
  teams.forEach((name, k) => {
    const mine = list.filter((t) => of(t) === name), n = mine.filter((t) => t.status !== 'done').length;
    const side = tall[1] <= tall[0] ? 1 : 0;
    tall[side] += mine.length + 1.5;
    sides[side].push(`<li class="branch" style="order:${k};--c:var(--c${k % 5})"><div class="team"><b class="on">${esc(name)}</b><small>${leads[name] ? `Lead ${esc(leads[name])} · ` : ''}${n ? `${n} open` : 'nothing open'}</small></div>
${mine.length ? `<ul class="tasks">${mine.map((t) => task(env, t, now)).join('')}</ul>` : ''}</li>`);
  });

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>M-CATS club map</title>
<link rel="preload" href="/fonts/playfair.woff2" as="font" type="font/woff2" crossorigin>
<style>
@font-face { font-family: 'Playfair MCATS'; src: url('/fonts/playfair.woff2') format('woff2'); font-weight: 400 700; font-display: swap; }
@font-face { font-family: 'Cormorant'; src: url('/fonts/cormorant.woff2') format('woff2'); font-weight: 300 700; font-display: swap; }
@font-face { font-family: 'Cormorant'; src: url('/fonts/cormorant-italic.woff2') format('woff2'); font-weight: 300 700; font-style: italic; font-display: swap; }
@font-face { font-family: 'Plex Mono'; src: url('/fonts/plex-mono.woff2') format('woff2'); font-weight: 400; font-display: swap; }
/* the site's dark theme, and its paper-and-ink light theme */
:root { color-scheme: dark; --bg: #0d0d0c; --fg: #eeebe4; --dim: #b9b5ad; --muted: #85817a; --ink: rgba(238, 235, 228, .42); --late: #ff7a66; --grain: .16; --speck: 1;
  --ca-r: rgba(255, 30, 70, .9); --ca-b: rgba(30, 140, 255, .95); --select: #a08cf6;
  --c0: #f3d3a0; --c1: #9cc1ea; --c2: #e58fc4; --c3: #a08cf6; --c4: #6f86f2; } /* a colour per team, from the site's palette */
@media (prefers-color-scheme: light) { :root { color-scheme: light; --bg: #fbf6ee; --fg: #241b3a; --dim: #4a4060; --muted: #675c70; --ink: rgba(36, 27, 58, .45); --late: #c2331f; --grain: .07; --speck: 0;
  --ca-r: rgba(232, 40, 90, .5); --ca-b: rgba(40, 120, 240, .55); --select: #6a4fd0;
  --c0: #c98a2e; --c1: #3f7cc0; --c2: #c4508e; --c3: #6a4fd0; --c4: #4a62d8; } }
* { box-sizing: border-box; }
html { font-size: 93.75%; -webkit-tap-highlight-color: transparent; }
body { margin: 0; padding: clamp(1.25rem, 4vw, 3.5rem); min-height: 100vh; background: var(--bg); color: var(--fg); font: 400 1.2rem/1.45 'Cormorant', Georgia, serif; -webkit-font-smoothing: antialiased; }
body::after { content: ''; position: fixed; inset: 0; z-index: 9; pointer-events: none; opacity: var(--grain); /* the site's film grain */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); filter: invert(calc(1 - var(--speck))); }
::selection { background: var(--select); color: var(--bg); }
:focus-visible { outline: 1px solid var(--fg); outline-offset: 4px; }
a { color: inherit; text-decoration: none; } ul { list-style: none; margin: 0; padding: 0; }
h1, .team b { font-family: 'Playfair MCATS', 'Playfair Display', Didot, 'Bodoni 72', serif; font-weight: 700; text-transform: uppercase; letter-spacing: -.02em; }
h1 { margin: 0 0 1.1rem; font-size: clamp(3rem, 8vw, 5.5rem); line-height: .86; font-variation-settings: 'opsz' 300; text-shadow: -.045em 0 .02em var(--ca-r), .045em 0 .02em var(--ca-b); }
header p { margin: 0 0 .9rem; max-width: 34rem; color: var(--dim); text-wrap: pretty; } header p b { color: var(--fg); font-weight: 600; }
small, .count, footer { display: block; font: 400 .72rem/1.6 'Plex Mono', ui-monospace, Menlo, monospace; letter-spacing: .12em; text-transform: uppercase; color: var(--dim); }
.count { color: var(--muted); font-variant-numeric: tabular-nums; } .count b { font-weight: 400; color: var(--fg); } .count .bad, .late em { color: var(--late); }
em { display: block; font: italic 400 1.05rem/1.2 'Cormorant', Georgia, serif; letter-spacing: 0; text-transform: none; color: var(--fg); }

.map { position: relative; display: flex; align-items: center; justify-content: center; gap: 4.5rem; margin-top: 3.5rem; }
.wires { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; fill: none; stroke: var(--ink); stroke-linecap: round; }
.wires path { opacity: .7; } .wires .late { stroke: var(--late) !important; opacity: 1; } .wires .done { opacity: .3; }
.root { flex: none; width: 7.5rem; } .lion { display: block; width: 100%; height: auto; stroke-width: .5; overflow: visible; }
.side { flex: 1; display: flex; flex-direction: column; gap: 2.6rem; } .left { align-items: flex-end; text-align: right; }
.branch { display: flex; align-items: center; gap: 3rem; } .left .branch { flex-direction: row-reverse; }
.on { display: block; border-bottom: 1px solid color-mix(in srgb, var(--c, var(--ink)) 70%, transparent); } /* the line a branch arrives on */
.team { flex: none; } .team b { color: var(--c); padding-bottom: .3rem; border-bottom-width: 1.5px; font-size: 1.75rem; line-height: 1; font-variation-settings: 'opsz' 72; }
.team small, .task small { margin-top: .4rem; }
.tasks { display: flex; flex-direction: column; gap: 1.15rem; } .left .tasks { align-items: flex-end; }
.task { display: block; max-width: 15.5rem; } .task b { padding-bottom: .25rem; font-weight: 600; font-size: 1.22rem; line-height: 1.18; text-wrap: balance; transition: border-color .2s; }
.task:hover b, .task:focus-visible b { border-color: var(--fg); }
.late .on { border-color: var(--late); } .done .task { color: var(--muted); } .done b { font-weight: 400; text-decoration: line-through; text-decoration-thickness: 1px; } .done small, .done em { color: var(--muted); }
footer { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; margin-top: 4rem; color: var(--muted); }
button { font: inherit; letter-spacing: inherit; text-transform: inherit; color: var(--dim); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; text-underline-offset: .3em; text-decoration-color: var(--ink); }
button:hover { color: var(--fg); }

/* the one moving thing: the lion draws itself, then the branches grow out of it */
.lion path, .wires path { stroke-dasharray: 1; animation: draw 1.4s cubic-bezier(.2, .7, .1, 1) backwards; } .wires path { animation-duration: 1.1s; animation-delay: .5s; }
@keyframes draw { from { stroke-dashoffset: 1; } }
.still .lion path, .still .wires path, .settled .wires path { animation: none; }
@media (prefers-reduced-motion: reduce) { .lion path, .wires path { animation: none; } }

/* narrower screens: each team as a short list, so nothing runs off the side */
@media (max-width: 1100px) {
  .map { display: grid; grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); gap: 3rem; align-items: start; margin-top: 2.5rem; } .side { display: contents; } .left { text-align: left; } .root, .wires { display: none; }
  .branch, .left .branch { flex-direction: column; align-items: stretch; gap: 0; } .tasks, .left .tasks { align-items: stretch; gap: 0; }
  .task { max-width: none; padding: .8rem 0; border-bottom: 1px solid color-mix(in srgb, var(--ink) 40%, transparent); } .task b { border: 0; padding: 0; } .task small { margin-top: .2rem; }
}
</style></head><body>
<header><h1>Club map</h1>
<p>What every M-CATS team is working on right now, and what got done this week. It fills itself in from the tasks forum, so to add something, run <b>/task</b> in Discord. Tap a task to open its post.</p>
<span class="count"><b>${open.length}</b> open · <b${late ? ' class="bad"' : ''}>${late}</b> late · <b>${list.length - open.length}</b> done this week</span></header>
<div class="map"><svg class="wires" aria-hidden="true"></svg><ul class="side left">${sides[0].join('')}</ul>
<div class="root">${lion}</div><ul class="side right">${sides[1].join('')}</ul></div>
<footer><span>As of ${esc(say(now))}. Reload for the latest.</span><button type="button" id="motion"></button></footer>
<script>
const html = document.documentElement, map = document.querySelector('.map'), wires = map.querySelector('.wires'), root = map.querySelector('.root'), btn = document.getElementById('motion');
const still = (v) => { html.classList.toggle('still', v); btn.textContent = v ? 'Motion is off' : 'Motion is on'; };
still(localStorage.mapStill === '1'); btn.onclick = () => still((localStorage.mapStill = html.classList.contains('still') ? '0' : '1') === '1');
function draw() {
  const m = map.getBoundingClientRect(), r = root.getBoundingClientRect();
  // from (x1, y1) into the near end of the line under "to"
  const wire = (x1, y1, to, right, w, cls) => {
    const b = to.getBoundingClientRect(), c = to.closest('.branch').style.getPropertyValue('--c'), x2 = (right ? b.left : b.right) - m.left, y2 = b.bottom - m.top - w / 2, mid = (x1 + x2) / 2;
    return '<path pathLength="1" class="' + cls + '" style="stroke:' + c + '" stroke-width="' + w + '" d="M' + x1 + ' ' + y1 + 'C' + mid + ' ' + y1 + ' ' + mid + ' ' + y2 + ' ' + x2 + ' ' + y2 + '"/>';
  };
  wires.innerHTML = [...map.querySelectorAll('.branch')].map((br) => {
    const team = br.querySelector('.team .on'), t = team.getBoundingClientRect(), right = t.left > r.left;
    return wire((right ? r.right : r.left) - m.left, r.top + r.height / 2 - m.top, team, right, 1.5, '')
      + [...br.querySelectorAll('.task .on')].map((el) => wire((right ? t.right : t.left) - m.left, t.bottom - m.top - .75, el, right, 1, el.closest('li').className)).join('');
  }).join('');
}
new ResizeObserver(draw).observe(map); document.fonts.ready.then(draw);
setTimeout(() => html.classList.add('settled'), 2000); // later redraws (a resize) shouldn't replay the animation
</script>
</body></html>`;
}
