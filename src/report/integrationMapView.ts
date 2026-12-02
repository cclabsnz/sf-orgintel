// src/report/integrationMapView.ts
// View B: what the org talks to, as boxes and lines in inline SVG. Markup only: where each box
// sits and what it claims is decided by `anatomy/view/integrationLayout.ts`, and which item sits
// on which row by `anatomy/view/integrationMap.ts`.
//
// Rules the drawing keeps (DESIGN_BRIEF.md, and the designs for View B and its business context):
//
//  1. A box leads with what the org says the thing is, and keeps its API name beneath as
//     evidence. When the org says nothing, the API name stands alone: no empty line, no "unknown".
//  2. Evidence is drawn, and written in the legend: a solid line is in use, dashed is configured
//     with no use found, dotted could not be checked, a hatched box is a call whose destination is
//     not named. A line's weight is its use, and its figure is printed beside it.
//  3. Cadmium is selection only. It appears in exactly one CSS rule, scoped to `.sel`.
//  4. Nothing is capped. A folded box lists every member in the readout, and the canvas grows.
//  5. Every statement in the readout says where it came from.
//
// Everything that came from the org is escaped on its way into markup, and the readouts are
// `<`-safe JSON written into the page through `textContent`, never `innerHTML`.
import { esc } from '@cclabsnz/sf-core';
import type { IntegrationMap } from '../anatomy/view/integrationMap.js';
import { GEOMETRY as G, layoutIntegrationMap, type LBox, type LLine, type MapLayout } from '../anatomy/view/integrationLayout.js';

/** Average advance of each face at the size it is set, for truncating on the canvas. */
const BODY_W = 6.4;
const DISPLAY_W = 7.6;
const MONO_W = 5.9;
const INSET = 10;

const r = (n: number): number => Math.round(n * 10) / 10;

function clip(s: string, room: number, advance: number): string {
  const max = Math.max(2, Math.floor(room / advance));
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

function text(cls: string, x: number, y: number, s: string, room: number, advance: number, anchor = ''): string {
  return `<text class="${cls}" x="${r(x)}" y="${r(y)}"${anchor}>${esc(clip(s, room, advance))}</text>`;
}

/** Words packed greedily into at most two lines of `chars`; the second is cut if it must be. */
function wrap2(s: string, chars: number): [string, string] {
  const words = s.split(' ');
  let first = '';
  let i = 0;
  for (; i < words.length; i += 1) {
    const next = first === '' ? words[i] : `${first} ${words[i]}`;
    if (next.length > chars && first !== '') break;
    first = next;
  }
  return [first, words.slice(i).join(' ')];
}

const STATUS_CLASS: Record<string, string> = { inUse: 'use', configuredOnly: 'idle', unverified: 'unver' };

function boxClass(b: LBox): string {
  if (b.kind === 'unresolved') return 'unres';
  if (b.kind === 'product' || b.kind === 'org') return 'prod';
  return STATUS_CLASS[b.status ?? 'inUse'];
}

function renderBox(b: LBox, i: number, label: string | null): string {
  const room = b.w - INSET * 2;
  const full = [b.line1, b.line2, b.badge, label].filter((s): s is string => s !== null).join(' · ');
  const caret = b.folds.length > 0 ? '▸ ' : '';
  const x = b.x + INSET;
  let body: string;
  if (b.kind === 'product' || b.kind === 'org') {
    const titles = b.h > G.product ? wrap2(b.line1, G.productChars) : [b.line1];
    let y = b.y + 21;
    body = titles.map((t, k) => text('t pt', x, y + 16 * k, t, room, DISPLAY_W)).join('');
    y += 16 * (titles.length - 1) + 15;
    if (b.line2 !== null) {
      body += text('t api', x, y, b.line2, room, MONO_W);
      y += 14;
    }
    if (b.badge !== null) body += text('t badge', x, y, b.badge, room, MONO_W);
  } else {
    const rest = [b.line2 !== null ? { cls: 'api', s: b.line2 } : null, label !== null ? { cls: 'data', s: label } : null]
      .filter((v): v is { cls: string; s: string } => v !== null);
    const first = rest.length === 0 ? b.y + b.h / 2 + 4 : b.y + 16;
    body =
      text(`t${b.status === 'inUse' || b.kind === 'unresolved' ? '' : ' dim'}`, x, first, caret + b.line1, room, BODY_W) +
      rest.map((v, k) => text(`t ${v.cls}`, x, first + 13 * (k + 1), v.s, room, MONO_W)).join('');
  }
  return (
    `<g class="b ${boxClass(b)}" data-i="${i}" data-row="${esc(b.row)}" tabindex="0" role="button" aria-label="${esc(full)}">` +
    `<title>${esc(full)}</title>` +
    `<rect x="${r(b.x)}" y="${r(b.y)}" width="${r(b.w)}" height="${r(b.h)}"/>` +
    body +
    `</g>`
  );
}

function renderLine(l: LLine): string {
  const d = l.points.map(([x, y], k) => `${k === 0 ? 'M' : 'L'}${r(x)},${r(y)}`).join(' ');
  const path = `<path class="ln ${l.style}" d="${d}" stroke-width="${r(l.weight)}"/>`;
  if (l.figure === null) return path;
  // The figure sits at the box end of the line: beside the caller, or before the destination.
  const inbound = l.points[0][0] < G.pL;
  const [x, y] = inbound ? l.points[0] : l.points[l.points.length - 1];
  const fig = inbound
    ? `<text class="fig" x="${r(x + 6)}" y="${r(y - 5)}">${esc(l.figure)}</text>`
    : `<text class="fig" x="${r(x - 6)}" y="${r(y - 5)}" text-anchor="end">${esc(l.figure)}</text>`;
  return path + fig;
}

function renderSvg(layout: MapLayout): string {
  const labels = new Map(layout.lines.filter((l) => l.label !== null).map((l) => [l.to, l.label]));
  const parts: string[] = [];
  parts.push(
    `<defs><pattern id="imap-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
      `<rect width="6" height="6" fill="#DFDCD5"/><line x1="0" y1="0" x2="0" y2="6" stroke="#B8B4AC" stroke-width="2"/></pattern></defs>`,
  );
  parts.push(
    `<text class="col" x="${G.inL}" y="20">CALLERS IN · OAUTH LOGINS, 90 DAYS</text>` +
      `<text class="col" x="${G.pL}" y="20">PRODUCT</text>` +
      `<text class="col" x="${G.outL}" y="20">DESTINATIONS OUT · TRACED CALLS</text>`,
  );
  layout.rows.forEach((row, k) => {
    const lines = layout.lines.filter((l) => l.row === row.key);
    // Faint lines first, so a solid line is never hidden under a dashed one.
    const ordered = [...lines.filter((l) => l.style !== 'solid'), ...lines.filter((l) => l.style === 'solid')];
    const boxes = layout.boxes.map((b, i) => ({ b, i })).filter(({ b }) => b.row === row.key);
    parts.push(
      `<g class="r" data-row="${esc(row.key)}" style="--i:${k}">` +
        `<line class="rule" x1="0" y1="${r(row.y)}" x2="${G.width}" y2="${r(row.y)}"/>` +
        ordered.map(renderLine).join('') +
        boxes.map(({ b, i }) => renderBox(b, i, labels.get(b.id) ?? null)).join('') +
        `</g>`,
    );
  });
  parts.push(`<line class="rule" x1="0" y1="${r(layout.height)}" x2="${G.width}" y2="${r(layout.height)}"/>`);
  return (
    `<svg viewBox="0 0 ${G.width} ${r(layout.height + 12)}" role="group" aria-label="Integration map: callers, products and destinations">` +
    parts.join('\n') +
    `</svg>`
  );
}

/** A readout title that may break after an underscore: API names have no spaces to wrap at. */
const breakable = (s: string): string => s.replace(/_/g, '_\u200b');

/** JSON for embedding in a `<script>` element: identical to `JSON.stringify` but `<`-safe. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const LEGEND = `<div class="imap-legend">
<span><svg viewBox="0 0 40 10" aria-hidden="true"><line x1="0" y1="5" x2="40" y2="5" class="ln solid" stroke-width="3"/></svg>In use</span>
<span><svg viewBox="0 0 40 10" aria-hidden="true"><line x1="0" y1="5" x2="40" y2="5" class="ln dashed" stroke-width="1.5"/></svg>Configured, no use found</span>
<span><svg viewBox="0 0 40 10" aria-hidden="true"><line x1="0" y1="5" x2="40" y2="5" class="ln dotted" stroke-width="1.5"/></svg>Use not checkable</span>
<span><svg viewBox="0 0 40 10" aria-hidden="true"><rect x="1" y="1" width="38" height="8" fill="url(#imap-hatch)" stroke="#8E8A82"/></svg>Destination not named</span>
<span>Weight: logins in, traced calls out</span>
</div>`;

const STYLE = `<style>
.imap-frame{--panel:#E8E6E1;--case:#DAD7D0;--screen:#DFDCD5;--edge:#9A968E;--ink:#111111;--dim:#5E5A53;--g2:#8E8A82;
  --snap:cubic-bezier(0.7,0,0.2,1);
  --mono:"Martian Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  --body:Switzer,"Helvetica Neue",Arial,sans-serif;
  --disp:"Space Grotesk","Helvetica Neue",Arial,sans-serif;
  border:2px solid var(--edge);border-radius:5px;background:var(--panel);overflow:hidden;
  width:min(calc(100vw - 32px),1440px);margin:12px 0 12px calc(50% - min(50vw - 16px,720px));box-sizing:border-box}
.imap-body{display:grid;grid-template-columns:minmax(0,1fr) 280px}
.imap{background:var(--screen);overflow-x:auto;border-right:1px solid var(--edge)}
.imap svg{display:block;width:100%;min-width:900px;height:auto}
.imap .col{font:600 9px var(--mono);letter-spacing:.1em;fill:var(--dim)}
.imap .rule{stroke:var(--edge);stroke-width:1}
.imap .r{transition:opacity 140ms var(--snap)}
.imap.has-sel .r.dim{opacity:.22}
.imap .b{cursor:pointer;outline:none}
.imap .b rect{fill:var(--panel);stroke:var(--ink);stroke-width:1.5;transition:fill 140ms var(--snap)}
.imap .b:hover rect{fill:#F1EFEA}
.imap .b:focus-visible rect{stroke-width:3}
.imap .b.idle rect{fill:var(--screen);stroke:var(--g2);stroke-dasharray:4 3}
.imap .b.unver rect{fill:var(--screen);stroke:var(--g2);stroke-dasharray:1.5 2.5}
.imap .b.unres rect{fill:url(#imap-hatch);stroke:var(--g2)}
.imap .b.prod rect{fill:var(--case);stroke-width:2}
.imap .b.sel rect{fill:#F2C200}
.imap .t{font:500 12px var(--body);fill:var(--ink);pointer-events:none}
.imap .t.dim{fill:var(--dim)}
.imap .t.pt{font:700 14px var(--disp);letter-spacing:-.01em}
.imap .t.api{font:400 9px var(--mono);letter-spacing:.02em;fill:var(--dim)}
.imap .t.badge{font:600 9px var(--mono);letter-spacing:.1em;text-transform:uppercase;fill:var(--dim)}
.imap .t.data{font:400 9px var(--mono);letter-spacing:.02em;fill:var(--ink)}
.imap .fig{font:600 10px var(--mono);fill:var(--ink);font-variant-numeric:tabular-nums}
.imap .ln,.imap-legend .ln{fill:none;stroke:var(--ink);stroke-linejoin:miter}
.imap .ln.dashed,.imap-legend .ln.dashed{stroke:var(--g2);stroke-dasharray:4 3}
.imap .ln.dotted,.imap-legend .ln.dotted{stroke:var(--g2);stroke-dasharray:1.5 2.5}
.imap .ln.unresolved{stroke:var(--g2);stroke-dasharray:7 2 1 2}
.imap-readout{position:sticky;top:0;align-self:start;padding:16px 18px;max-height:100vh;overflow-y:auto}
.imap-readout .ro-t{font:700 17px/1.15 var(--disp);margin:0 0 6px;word-break:break-word}
.imap-readout .ro-k{font:600 9px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--dim);margin-top:12px}
.imap-readout .ro-v{font:500 13px/1.35 var(--body);word-break:break-word}
.imap-readout .ro-s{font:400 9px/1.3 var(--mono);letter-spacing:.04em;color:var(--dim);margin-top:2px}
.imap-legend{border-top:1px solid var(--edge);padding:10px 16px;display:flex;flex-wrap:wrap;gap:22px;font:400 10px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.imap-legend svg{display:inline-block;width:40px;height:10px;vertical-align:middle;margin-right:8px}
.imap-hint{display:none}
.imap-notes{margin:0;padding:10px 16px;border-bottom:1px solid var(--edge);font:500 13px/1.4 var(--body)}
@media (prefers-reduced-motion:no-preference){
  .imap .r{animation:imap-in 260ms var(--snap) backwards;animation-delay:calc(var(--i)*40ms)}
  @keyframes imap-in{from{opacity:0}to{opacity:1}}
}
@media (prefers-reduced-motion:reduce){.imap .r,.imap .b rect{transition:none;animation:none}}
@media (max-width:820px){.imap-hint{display:block;margin:0;padding:8px 16px;border-bottom:1px solid var(--edge);font:400 10px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}.imap-body{grid-template-columns:1fr}.imap{border-right:0}.imap-readout{position:static;border-top:1px solid var(--edge);max-height:none}}
</style>`;

const SCRIPT = `(function(){
var root=document.getElementById('imap');if(!root)return;
var data=JSON.parse(document.getElementById('imap-data').textContent);
var ro=document.getElementById('imap-readout');var idle=ro.innerHTML;
var boxes=root.querySelectorAll('.b');var rows=root.querySelectorAll('.r');
function add(cls,s){var e=document.createElement(cls==='ro-t'?'p':'div');e.className=cls;e.textContent=s;ro.appendChild(e)}
function fill(d){ro.textContent='';add('ro-t',d.title);d.facts.forEach(function(f){add('ro-k',f.k);add('ro-v',f.v);if(f.source)add('ro-s',f.source)})}
function clear(){boxes.forEach(function(b){b.classList.remove('sel')});rows.forEach(function(g){g.classList.remove('dim')});root.classList.remove('has-sel');ro.innerHTML=idle}
function pick(b){var on=b.classList.contains('sel');clear();if(on)return;b.classList.add('sel');root.classList.add('has-sel');
var row=b.getAttribute('data-row');rows.forEach(function(g){if(g.getAttribute('data-row')!==row)g.classList.add('dim')});
fill(data[Number(b.getAttribute('data-i'))])}
boxes.forEach(function(b){b.addEventListener('click',function(){pick(b)});b.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(b)}})});
document.addEventListener('keydown',function(e){if(e.key==='Escape')clear()});
})();`;

function notes(m: IntegrationMap): string {
  const said: string[] = [];
  if (!m.inboundRead) said.push('Inbound callers were not read, so none are drawn. See coverage above.');
  else if (!m.tokensRead) said.push('OAuth tokens were not read: callers seen only in logins are drawn, and token use is unknown.');
  if (!m.loginsRead) said.push('OAuth logins were not read: line weights for callers are not measured.');
  if (!m.dataRead) said.push('The Apex or the object labels were not read, so the data the calls touch was not read.');
  return said.length > 0 ? `<p class="imap-notes">${said.map(esc).join('<br>')}</p>` : '';
}

/** What the readout says before anything is selected: the whole map in four figures. */
function summary(m: IntegrationMap): string {
  const products = m.rows.filter((row) => row.kind === 'product').length;
  const callers = m.rows.reduce((n, row) => n + row.inUseIn, 0);
  const destinations = m.rows.reduce((n, row) => n + row.inUseOut, 0);
  const facts: Array<[string, number]> = [
    ['Products that integrate', products],
    ['Callers in use', callers],
    ['Destinations in use', destinations],
    ['Calls with no destination named', m.unresolved.length],
  ];
  return (
    `<p class="ro-t">This org</p>` +
    facts.map(([k, v]) => `<div class="ro-k">${k}</div><div class="ro-v">${v.toLocaleString('en-US')}</div>`).join('') +
    `<div class="ro-s">Select a box to read its evidence and where each statement came from.</div>`
  );
}

function unresolvedTable(m: IntegrationMap): string {
  if (m.unresolved.length === 0) return '';
  const body = m.unresolved
    .map(
      (u) =>
        `<tr><td>${esc(u.caller ?? 'no owner found')}</td>` +
        `<td class="muted">${esc(u.via.map((h) => h.name).join(' › ') || 'none')}</td>` +
        `<td class="muted">${esc(u.detection)}</td></tr>`,
    )
    .join('');
  return `<h3 style="font-size:15px;margin-top:22px">Calls with no destination named (${m.unresolved.length})</h3>
<p class="muted">A call was found, but it names no Named Credential or Remote Site Setting, so there is
nothing to draw it to. Listed here rather than dropped.</p>
<div style="overflow-x:auto"><table><thead><tr><th>Caller</th><th>Chain</th><th>Detection</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function renderIntegrationMap(m: IntegrationMap): string {
  const heading = `<h2>What this org talks to <span class="muted" style="font-size:13px">(callers, products, destinations)</span></h2>`;
  if (m.empty) return `${heading}\n<p>No integration found in either direction.</p>`;

  const layout = layoutIntegrationMap(m);
  const idle =
    m.idleProducts > 0
      ? `<p class="muted">${m.idleProducts} ${m.idleProducts === 1 ? 'product' : 'products'} with no integration found.</p>`
      : '';

  return `${heading}
<p class="muted">Each box leads with what the org says it is, with its API name beneath. Products
that integrate sit in the middle, the org last; callers on the left, the systems their code calls on
the right. Select a box to read its evidence and where each statement came from.</p>
${STYLE}
<div class="imap-frame">
${notes(m)}<p class="imap-hint">Scroll sideways for products and destinations →</p>
<div class="imap-body">
<div class="imap" id="imap">
${renderSvg(layout)}
</div>
<div class="imap-readout" id="imap-readout" aria-live="polite">${summary(m)}</div>
</div>
${LEGEND}
</div>
<script type="application/json" id="imap-data">${jsonForScript(layout.boxes.map((b) => ({ ...b.readout, title: breakable(b.readout.title) })))}</script>
<script>${SCRIPT}</script>
${idle}
<p class="muted">"In use" outbound means a code path to it was traced, not that traffic was observed. What a call reads and writes is read from its Apex, one call deep, and is approximate.</p>
${unresolvedTable(m)}`;
}
