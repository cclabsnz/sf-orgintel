// src/report/integrationMapView.ts
// View B: what the org talks to, inbound and outbound, as inline SVG. Markup only: which cell
// sits where, and with what evidence, is decided by `anatomy/view/integrationMap.ts`.
//
// Rules the drawing keeps (DESIGN_BRIEF.md, ANATOMY_SPEC.md section 6, and the design for View B):
//
//  1. Every bar prints its number, on one numbered scale shared by every inbound row. A bar
//     without a figure is a decoration, and this is an instrument.
//  2. Evidence is written, not shaded. In use is set in ink; configured only drops to the dim
//     graphite of the ramp under a rule that says so; unverified says UNVERIFIED.
//  3. Cadmium is selection only. It appears in exactly one CSS rule, scoped to `.sel`.
//  4. Nothing is capped. The canvas grows with the rows, so a long list costs scrolling, never
//     a silent omission.
//
// Everything that came from the org is escaped on its way into markup, and the embedded data is
// `<`-safe JSON written through `textContent`, never `innerHTML`.
import { esc } from '@cclabsnz/sf-core';
import type { InboundCell, IntegrationMap, MapRow, OutboundCell } from '../anatomy/view/integrationMap.js';

const WIDTH = 880;
const LINE = 18;
const ROW_PAD = 10;
const HEADER = 54;

const IN_NAME_X = 8;
const BAR_X = 190;
const BAR_W = 80;
const FIG_X = BAR_X + BAR_W + 6;
const EV_X = 320;
const BOX_X = 400;
const BOX_W = 140;
const DIR_X = 556;
const OUT_X = 576;
/** Where an inbound line may run to: the gap before the org column. */
const IN_RIGHT = BOX_X - 16;

const CHAR_W = 6.2;
/** Advance of the 10.5px face the never-issued list is set in. */
const NEVER_CHAR_W = 5.6;

const INK = '#2b2823';
const DIM = '#8E8A82';
const RULE = '#a49c8e';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,monospace';

const r = (n: number): number => Math.round(n * 10) / 10;
const fmt = (n: number): string => n.toLocaleString('en-US');

function truncate(s: string, available: number, charWidth: number): string {
  const max = Math.floor(available / charWidth);
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`;
}

/** A label that may be cut on the canvas, with the whole of it a hover away. */
function label(cls: string, x: number, y: number, s: string, available: number, extra = ''): string {
  const shown = truncate(s, available, CHAR_W);
  const title = shown === s ? '' : `<title>${esc(s)}</title>`;
  return `<text class="${cls}" x="${x}" y="${r(y)}"${extra}>${esc(shown)}${title}</text>`;
}

type InLine =
  | { kind: 'rule'; text: string }
  | { kind: 'note'; text: string }
  | { kind: 'never'; text: string }
  | { kind: 'cell'; cell: InboundCell };

/** A configured app no token was ever issued to: listed by name, several to a line. */
const neverIssued = (c: InboundCell): boolean => c.status === 'configuredOnly' && c.tokens === 0 && c.logins90d === 0;

/** Names packed into lines that fit the inbound column, every name kept whole. */
function pack(names: string[]): string[] {
  const max = Math.floor((IN_RIGHT - IN_NAME_X) / NEVER_CHAR_W);
  const lines: string[] = [];
  let line = '';
  for (const n of names) {
    const next = line === '' ? n : `${line} · ${n}`;
    if (next.length > max && line !== '') {
      lines.push(line);
      line = n;
    } else line = next;
  }
  if (line !== '') lines.push(line);
  return lines;
}
type OutLine = { kind: 'rule'; text: string } | { kind: 'cell'; cell: OutboundCell };

function inboundLines(row: MapRow, m: IntegrationMap): InLine[] {
  const lines: InLine[] = [];
  // What was not read is said where the reading would have been, before what was. Callers seen in
  // the reads that did succeed are still listed: a refusal elsewhere does not unsee them.
  if (row.kind === 'org') {
    if (!m.inboundRead) lines.push({ kind: 'note', text: 'Inbound callers not read. See coverage above.' });
    else if (!m.tokensRead) lines.push({ kind: 'rule', text: 'OAUTH TOKENS NOT READ' });
    if (!m.loginsRead) lines.push({ kind: 'rule', text: 'OAUTH LOGINS NOT READ' });
  }
  if (row.kind === 'org' && row.inbound.length > 0) lines.push({ kind: 'rule', text: 'ORG-WIDE, BY USE' });
  // Apps a token was never issued to are dormant access too, but on a real org twenty of them were
  // the platform's own mobile and admin apps, one per line, burying the seven tokens left unused
  // for years. They keep every name; they just stop taking a line each.
  const never = row.inbound.filter(neverIssued);
  let last: InboundCell['status'] = 'inUse';
  for (const cell of row.inbound) {
    if (neverIssued(cell)) continue;
    if (cell.status !== last && cell.status !== 'inUse') {
      lines.push({ kind: 'rule', text: cell.status === 'configuredOnly' ? 'CONFIGURED ONLY' : 'UNVERIFIED' });
      last = cell.status;
    }
    lines.push({ kind: 'cell', cell });
  }
  if (never.length > 0) {
    lines.push({ kind: 'rule', text: `NEVER ISSUED A TOKEN (${never.length})` });
    for (const text of pack(never.map((c) => c.name))) lines.push({ kind: 'never', text });
  }
  return lines;
}

function outboundLines(row: MapRow): OutLine[] {
  const lines: OutLine[] = [];
  let ruled = false;
  for (const cell of row.outbound) {
    if (cell.status !== 'inUse' && !ruled) {
      lines.push({ kind: 'rule', text: 'CONFIGURED, NO CALLER FOUND' });
      ruled = true;
    }
    lines.push({ kind: 'cell', cell });
  }
  return lines;
}

function evidence(c: InboundCell): string {
  if (c.status === 'unverified') return c.tokens === null ? 'tokens not read' : 'UNVERIFIED';
  if (c.logins90d > 0) return c.lastUsed ?? '';
  if (c.tokens === null || c.lifetimeUses === null) return 'tokens not read';
  if (c.tokens === 0) return 'no token';
  return `${fmt(c.lifetimeUses)} uses · ${c.lastUsed ?? 'never used'}`;
}

function cellTitle(c: InboundCell, m: IntegrationMap): string {
  const parts = [
    c.name,
    `${fmt(c.logins90d)} OAuth logins in 90 days`,
    c.lifetimeUses === null ? 'tokens not read' : `${fmt(c.lifetimeUses)} token uses, lifetime`,
    c.lastUsed ? `last used ${c.lastUsed}` : 'never used',
    !m.connectedAppsRead ? 'Connected Apps not read' : c.configured ? 'configured Connected App' : 'not matched to a configured app',
  ];
  if (c.status === 'unverified') {
    parts.push(
      c.tokens === null
        ? 'unverified: OAuth tokens were not read'
        : !m.loginsRead
          ? 'unverified: OAuth logins were not read'
          : 'unverified: this user may see only their own tokens',
    );
  }
  return parts.join(' · ');
}

function renderInbound(lines: InLine[], top: number, m: IntegrationMap): string {
  const max = m.inboundScaleMax;
  return lines
    .map((l, i) => {
      const y = top + i * LINE + 13;
      if (l.kind === 'rule') return `<text class="rule" x="${IN_NAME_X}" y="${r(y)}">${esc(l.text)}</text>`;
      if (l.kind === 'note') return `<text class="note" x="${IN_NAME_X}" y="${r(y)}">${esc(l.text)}</text>`;
      if (l.kind === 'never') return `<text class="never dim" x="${IN_NAME_X}" y="${r(y)}">${esc(l.text)}</text>`;
      const c = l.cell;
      const dim = c.status === 'inUse' ? '' : ' dim';
      const name = label(`name${dim}`, IN_NAME_X, y, c.name, BAR_X - IN_NAME_X - 10);
      const bar =
        c.logins90d > 0 && max > 0
          ? `<rect class="bar" x="${BAR_X}" y="${r(y - 9)}" width="${r(Math.max(1, (c.logins90d / max) * BAR_W))}" height="10"/>` +
            `<text class="fig" x="${FIG_X}" y="${r(y)}">${fmt(c.logins90d)}</text>`
          : '';
      const ev = `<text class="ev${dim}" x="${c.logins90d > 0 ? EV_X : BAR_X}" y="${r(y)}">${esc(evidence(c))}</text>`;
      return `<g class="cell"><title>${esc(cellTitle(c, m))}</title>${name}${bar}${ev}</g>`;
    })
    .join('');
}

/** The evidence behind a destination: how many calls it stands for, and what makes them. */
function destTitle(c: OutboundCell): string {
  const calls = `${c.edges} ${c.edges === 1 ? 'call' : 'calls'}`;
  const chain = c.via.filter((h) => h.type !== 'NamedCredential' && h.type !== 'RemoteProxy').map((h) => h.name);
  const how =
    c.status !== 'inUse' ? 'configured, no caller found' : chain.length > 0 ? `traced via ${chain.join(' › ')}` : 'traced';
  return `${c.endpoint} · ${calls} · ${how}`;
}

function renderOutbound(lines: OutLine[], top: number): string {
  return lines
    .map((l, i) => {
      const y = top + i * LINE + 13;
      if (l.kind === 'rule') return `<text class="rule" x="${OUT_X}" y="${r(y)}">${esc(l.text)}</text>`;
      const c = l.cell;
      const dim = c.status === 'inUse' ? '' : ' dim';
      return `<g class="cell"><title>${esc(destTitle(c))}</title>${label(`dest${dim}`, OUT_X, y, c.endpoint, WIDTH - OUT_X - 8)}</g>`;
    })
    .join('');
}

function header(max: number): string {
  // Labelled at its ends only. A middle label collided with the maximum on a real org ("12,98325,965"),
  // and an unreadable scale is worse than none. The minor tick still marks the half.
  const end = BAR_X + BAR_W;
  const tickMarks =
    `<line x1="${BAR_X}" y1="38" x2="${BAR_X}" y2="42" stroke="${RULE}"/>` +
    `<text class="tick" x="${BAR_X}" y="51">0</text>` +
    (max > 0
      ? `<line x1="${BAR_X + BAR_W / 2}" y1="38" x2="${BAR_X + BAR_W / 2}" y2="41" stroke="${RULE}"/>` +
        `<line x1="${end}" y1="38" x2="${end}" y2="42" stroke="${RULE}"/>` +
        `<text class="tick" x="${end}" y="51" text-anchor="end">${fmt(max)}</text>`
      : '');
  return (
    `<text class="col" x="${IN_NAME_X}" y="14">INBOUND · WHO CALLS IN</text>` +
    `<text class="col" x="${BOX_X}" y="14">ORG</text>` +
    `<text class="col" x="${OUT_X}" y="14">OUTBOUND · WHAT IT CALLS</text>` +
    `<text class="tick" x="${IN_NAME_X}" y="30">OAUTH LOGINS, 90 DAYS</text>` +
    `<line x1="${BAR_X}" y1="38" x2="${BAR_X + BAR_W}" y2="38" stroke="${RULE}"/>${tickMarks}`
  );
}

interface Placed {
  svg: string;
  height: number;
}

function placeRow(row: MapRow, i: number, top: number, m: IntegrationMap): Placed {
  const ins = inboundLines(row, m);
  const outs = outboundLines(row);
  const height = Math.max(ins.length, outs.length, 2) * LINE + ROW_PAD * 2;
  const inner = top + ROW_PAD;
  const boxH = Math.min(height - ROW_PAD * 2, LINE * 2 + 8);
  const name = row.kind === 'org' ? 'org' : row.key;
  const counts = `${row.inbound.length} in · ${row.outbound.length} out`;
  const svg =
    `<g class="row" data-i="${i}" tabindex="0" role="button" aria-label="${esc(`${name}: ${counts}`)}">` +
    `<rect class="hit" x="0" y="${top}" width="${WIDTH}" height="${height}"/>` +
    `<line x1="0" y1="${top}" x2="${WIDTH}" y2="${top}" stroke="${RULE}" stroke-width="1"/>` +
    renderInbound(ins, inner, m) +
    `<rect class="box" x="${BOX_X}" y="${inner}" width="${BOX_W}" height="${boxH}"/>` +
    label('key', BOX_X + 10, inner + 16, name, BOX_W - 20) +
    `<text class="sub" x="${BOX_X + 10}" y="${r(inner + 31)}">${esc(counts)}</text>` +
    `<text class="dir" x="${DIR_X}" y="${r(inner + 20)}" text-anchor="middle">${row.twoWay ? '⇄' : '→'}</text>` +
    renderOutbound(outs, inner) +
    `</g>`;
  return { svg, height };
}

/** JSON for embedding in a `<script>` element: identical to `JSON.stringify` but `<`-safe. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function readoutFor(row: MapRow): string {
  const name = row.kind === 'org' ? 'org' : row.key;
  const inUse = row.inbound.filter((c) => c.status === 'inUse').length;
  const outUse = row.outbound.filter((c) => c.status === 'inUse').length;
  const uses = row.inbound.reduce((n, c) => n + (c.lifetimeUses ?? 0), 0);
  return (
    `${name}: ${row.inbound.length} inbound (${inUse} in use, ${fmt(uses)} lifetime token uses), ` +
    `${row.outbound.length} outbound (${outUse} with a traced caller)${row.twoWay ? ', both directions' : ''}.`
  );
}

const STYLE = `<style>
.imap{overflow-x:auto}
.imap svg{display:block;width:100%;min-width:${WIDTH}px;height:auto}
.imap text{font-size:11px;fill:${INK}}
.imap .col,.imap .rule,.imap .tick,.imap .sub{font-family:${MONO};text-transform:uppercase;letter-spacing:.1em}
.imap .col{font-size:10px;font-weight:600;fill:#5E5A53}
.imap .rule{font-size:9px;fill:#5E5A53}
.imap .never{font-size:10.5px}
.imap .tick,.imap .sub{font-size:9px;fill:#5E5A53}
.imap .fig,.imap .ev{font-family:${MONO};font-size:10px;font-variant-numeric:tabular-nums}
.imap .dim{fill:${DIM}}
.imap .note{fill:${INK};font-size:11.5px}
.imap .key{font-weight:600}
.imap .dir{font-size:15px}
.imap .bar{fill:#5E5A53}
.imap .hit{fill:transparent}
.imap .box{fill:#efece5;stroke:${RULE};stroke-width:1}
.imap .row{cursor:pointer;outline:none;transition:opacity 140ms cubic-bezier(0.7,0,0.2,1)}
.imap .box{transition:fill 140ms cubic-bezier(0.7,0,0.2,1),stroke 140ms cubic-bezier(0.7,0,0.2,1)}
.imap .row:hover .box,.imap .row:focus-visible .box{stroke:${INK};stroke-width:2}
.imap.has-sel .row:not(.sel){opacity:.25}
.imap .row.sel .box{fill:#F2C200;stroke:${INK}}
.imap-readout{position:sticky;top:0;z-index:1;background:var(--bg);font-family:${MONO};font-size:12px;letter-spacing:.04em;margin:0;padding:8px 0;min-height:1.6em}
@media (prefers-reduced-motion: reduce){.imap .box{transition:none}}
</style>`;

const SCRIPT = `(function(){
var root=document.getElementById('imap');if(!root)return;
var data=JSON.parse(document.getElementById('imap-data').textContent);
var out=document.getElementById('imap-readout');var idle=out.textContent;
var rows=root.querySelectorAll('.row');
function clear(){rows.forEach(function(g){g.classList.remove('sel')});root.classList.remove('has-sel');out.textContent=idle}
function pick(g){var on=g.classList.contains('sel');clear();if(on)return;g.classList.add('sel');root.classList.add('has-sel');out.textContent=data[Number(g.getAttribute('data-i'))]}
rows.forEach(function(g){g.addEventListener('click',function(){pick(g)});g.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(g)}})});
document.addEventListener('keydown',function(e){if(e.key==='Escape')clear()});
})();`;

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
  const heading = `<h2>What this org talks to <span class="muted" style="font-size:13px">(inbound, products, outbound)</span></h2>`;
  if (m.empty) return `${heading}\n<p>No integration found in either direction.</p>`;

  let top = HEADER;
  const placed = m.rows.map((row, i) => {
    const p = placeRow(row, i, top, m);
    top += p.height;
    return p.svg;
  });
  const height = top + ROW_PAD;

  const idle =
    m.idleProducts > 0
      ? `<p class="muted">${m.idleProducts} ${m.idleProducts === 1 ? 'product' : 'products'} with no integration found.</p>`
      : '';

  return `${heading}
<p class="muted">Products that integrate in either direction, then the org. Inbound callers sit
level with the product their name belongs to; outbound destinations with the product a call was
traced to. Select a row to isolate it.</p>
${STYLE}
<div class="imap-frame">
<p class="imap-readout" id="imap-readout" aria-live="polite">Select a row to read its evidence.</p>
<div class="imap" id="imap" style="border:1px solid var(--border);background:#f4f1ea">
<svg viewBox="0 0 ${WIDTH} ${r(height)}" role="img" aria-label="Integration map">
${header(m.inboundScaleMax)}
${placed.join('\n')}
</svg></div>
</div>
<script type="application/json" id="imap-data">${jsonForScript(m.rows.map(readoutFor))}</script>
<script>${SCRIPT}</script>
${idle}
<p class="muted">Outbound "in use" means a code path to it was traced, not that traffic was observed. Inbound use is OAuth logins in the last 90 days and token use.</p>
${unresolvedTable(m)}`;
}
