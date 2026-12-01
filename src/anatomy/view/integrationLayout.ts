// src/anatomy/view/integrationLayout.ts
// View B's geometry as data: every box, every line, and what the readout says about each, before
// any markup exists. Pure and deterministic, so where things sit and what they claim can be tested
// without drawing a picture.
//
// Callers sit on the left, products in the middle, destinations on the right. A line's dash says
// how strong its evidence is and its weight says how much it is used. Items with no use found fold
// into one box per row and side, so the org's real integrations are not buried under them; a folded
// box keeps every member, listed in its readout. Nothing is capped.
import type { ContextText, EdgeData } from '../types.js';
import type { Evidence, InboundCell, IntegrationMap, MapRow, OutboundCell, UnresolvedCall } from './integrationMap.js';

export type BoxKind = 'caller' | 'product' | 'org' | 'destination' | 'idle' | 'salesforceApps' | 'unresolved';
export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'unresolved';

export interface ReadoutFact {
  k: string;
  v: string;
  /** Where the statement came from, in words. Null for what the tool measured itself. */
  source: string | null;
}

export interface Readout {
  title: string;
  facts: ReadoutFact[];
}

export interface LBox {
  id: string;
  kind: BoxKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Plain language when the org holds any, else the API name. */
  line1: string;
  /** The API name under plain language; null when line 1 already is the API name. */
  line2: string | null;
  /** Product boxes only: what is in use either side. */
  badge: string | null;
  /** Evidence for a single item; null for a product or a fold. */
  status: Evidence | null;
  /** Folded boxes: how many items they stand for. Every one is in the readout. */
  folds: string[];
  row: string;
  readout: Readout;
}

export interface LLine {
  from: string;
  to: string;
  /** Orthogonal path, as [x, y] corners. */
  points: Array<[number, number]>;
  weight: number;
  style: LineStyle;
  /** What the code behind an in-use outbound line reads and writes. Drawn in the destination box. */
  label: string | null;
  /** The number the weight stands for: 90-day logins in, traced calls out. Null on a fold. */
  figure: string | null;
  row: string;
}

export interface MapLayout {
  width: number;
  height: number;
  /** Top of each row and its height, for the row rules and the selection dimming. */
  rows: Array<{ key: string; y: number; h: number }>;
  boxes: LBox[];
  lines: LLine[];
}

export const GEOMETRY = {
  width: 1080,
  top: 34,
  pad: 16,
  gap: 8,
  inL: 16,
  inR: 296,
  busL: 370,
  pL: 440,
  pR: 620,
  busR: 690,
  outL: 760,
  outR: 1064,
  /** Box heights by how many lines of text they hold. */
  h1: 26,
  h2: 38,
  h3: 50,
  product: 58,
  /** A product whose plain line needs two lines. */
  productTall: 72,
  /** Characters of the product face that fit one line of a product box. */
  productChars: 21,
} as const;

const MIN_W = 1.5;
const MAX_W = 9;
const IDLE_W = 1.25;
/** Object names per verb on the canvas; the readout lists them all. */
const PER_VERB = 2;

const STYLE: Record<Evidence, LineStyle> = { inUse: 'solid', configuredOnly: 'dashed', unverified: 'dotted' };
const EVIDENCE: Record<Evidence, string> = {
  inUse: 'In use',
  configuredOnly: 'Configured, no use found',
  unverified: 'Use could not be checked',
};
const FOLD_LABEL: Record<Exclude<Evidence, 'inUse'>, string> = {
  configuredOnly: 'no use found',
  unverified: 'use not checkable',
};

const fmt = (n: number): string => n.toLocaleString('en-US');
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const weight = (v: number, max: number): number => (max > 0 && v > 0 ? MIN_W + (MAX_W - MIN_W) * Math.sqrt(v / max) : MIN_W);

/** "reads A, B · writes C", at most three names per verb. Labels where the org has them. */
function verbs(d: EdgeData, perVerb: number): string {
  const name = (o: EdgeData['objects'][number]): string => o.label ?? o.name;
  const list = (names: string[]): string =>
    names.length <= perVerb ? names.join(', ') : `${names.slice(0, perVerb).join(', ')} +${names.length - perVerb}`;
  const reads = d.objects.filter((o) => o.reads).map(name);
  const writes = d.objects.filter((o) => o.writes).map(name);
  return [reads.length ? `reads ${list(reads)}` : '', writes.length ? `writes ${list(writes)}` : '']
    .filter((s) => s.length > 0)
    .join(' · ');
}

const SOURCE: Record<string, string> = {
  'product:orgDescription': 'from the app description',
  'product:orgLabel': 'from the app label',
  'NamedCredential:orgDescription': 'from the Named Credential description',
  'NamedCredential:orgLabel': 'from the Named Credential label',
  'RemoteProxy:orgDescription': 'from the Remote Site description',
  'RemoteProxy:orgLabel': 'from the Remote Site label',
};

function sourceOf(owner: 'product' | 'NamedCredential' | 'RemoteProxy', t: ContextText): string {
  if (t.source === 'catalogue') return 'from the sf-orgintel system catalogue';
  if (t.source === 'stated') return 'from the context file';
  return SOURCE[`${owner}:${t.source}`] ?? t.source;
}

function callerFacts(c: InboundCell, m: IntegrationMap): ReadoutFact[] {
  const facts: ReadoutFact[] = [{ k: 'Evidence', v: EVIDENCE[c.status], source: null }];
  if (c.salesforceKind) facts.push({ k: 'What it is', v: c.salesforceKind.text, source: 'from the Salesforce app catalogue' });
  facts.push({ k: 'OAuth logins, 90 days', v: m.loginsRead ? fmt(c.logins90d) : 'not read', source: null });
  facts.push({ k: 'Token uses, lifetime', v: c.lifetimeUses === null ? 'tokens not read' : fmt(c.lifetimeUses), source: null });
  facts.push({ k: 'Last used', v: c.lastUsed ?? (c.tokens === 0 ? 'no token issued' : 'never'), source: null });
  facts.push({
    k: 'Connected App',
    v: !m.connectedAppsRead ? 'not read' : c.configured ? 'configured in the org' : 'not matched to a configured app',
    source: null,
  });
  if (c.status === 'unverified') {
    facts.push({
      k: 'Why unverified',
      v: c.tokens === null ? 'OAuth tokens were not read' : !m.loginsRead ? 'OAuth logins were not read' : 'this user may see only their own tokens',
      source: null,
    });
  }
  return facts;
}

function destinationFacts(c: OutboundCell, m: IntegrationMap): ReadoutFact[] {
  const facts: ReadoutFact[] = [];
  const ctx = c.context;
  if (ctx?.plain) facts.push({ k: 'What it is', v: ctx.plain.text, source: sourceOf(c.destinationType, ctx.plain) });
  facts.push({ k: 'Configured as', v: c.destinationType === 'NamedCredential' ? 'Named Credential' : 'Remote Site Setting', source: null });
  if (ctx?.systemKind) facts.push({ k: 'System', v: ctx.systemKind.text, source: sourceOf(c.destinationType, ctx.systemKind) });
  if (ctx?.domain) facts.push({ k: 'Domain', v: ctx.domain, source: `from the ${c.destinationType === 'NamedCredential' ? 'Named Credential' : 'Remote Site'} endpoint` });
  facts.push({ k: 'Evidence', v: c.status === 'inUse' ? 'In use: a call to it was traced' : 'Configured, no caller found', source: null });
  facts.push({ k: 'Calls traced', v: fmt(c.status === 'inUse' ? c.edges : 0), source: null });
  if (c.startedBy.length > 0) facts.push({ k: 'Started by', v: c.startedBy.join(' · '), source: 'Integration Procedure in the traced chain' });
  const chain = c.via.filter((h) => h.type === 'OmniProcess' || h.type === 'ApexClass').map((h) => h.name);
  // The chain adds nothing when it is only the procedure already named as the starter.
  if (chain.length > 0 && !(chain.length === 1 && c.startedBy.includes(chain[0]))) {
    facts.push({ k: 'Chain', v: chain.join(' › '), source: null });
  }
  if (c.status === 'inUse') {
    if (c.data && c.data.objects.length > 0) {
      facts.push({ k: 'Data', v: `${verbs(c.data, Infinity)} (approximate)`, source: `derived from Apex: ${c.data.fromClasses.join(', ')}` });
    } else if (c.data) {
      facts.push({ k: 'Data', v: 'no objects found (approximate)', source: `derived from Apex: ${c.data.fromClasses.join(', ')}` });
    } else if (!m.dataRead || c.via.some((h) => h.type === 'ApexClass')) {
      // Either the reads behind data failed, or the chain names Apex that could not be read.
      facts.push({ k: 'Data', v: 'not read', source: null });
    }
  }
  return facts;
}

const FOUND: Record<UnresolvedCall['detection'], string> = {
  remoteActionChain: 'found through a Remote Action',
  apexCallout: 'found as an Apex callout',
  namedCredential: 'found in a REST Action',
  endpointOnly: 'found in configuration',
};

function unresolvedFacts(u: UnresolvedCall): ReadoutFact {
  return { k: 'Member', v: `${u.via.map((h) => h.name).join(' › ') || 'no chain'} · ${FOUND[u.detection]}`, source: null };
}

interface Item {
  box: Omit<LBox, 'x' | 'y' | 'w' | 'h' | 'row'> & { h: number };
  weight: number;
  style: LineStyle;
  label: string | null;
  figure: string | null;
}

/** A box tall enough for its lines of text: the first, the API name, the data label. */
const heightFor = (...extra: Array<string | null>): number =>
  [GEOMETRY.h1, GEOMETRY.h2, GEOMETRY.h3][extra.filter((s) => s !== null).length];

function callerItems(r: MapRow, m: IntegrationMap): Item[] {
  const items: Item[] = [];
  for (const c of r.inbound.filter((x) => x.status === 'inUse')) {
    items.push({
      box: {
        id: `${r.key}|in|${c.name}`, kind: 'caller', h: GEOMETRY.h1, line1: c.name, line2: null, badge: null,
        status: 'inUse', folds: [], readout: { title: c.name, facts: callerFacts(c, m) },
      },
      weight: weight(c.logins90d, m.inboundScaleMax),
      style: 'solid',
      label: null,
      figure: fmt(c.logins90d),
    });
  }
  for (const s of ['configuredOnly', 'unverified'] as const) {
    const group = r.inbound.filter((x) => x.status === s);
    if (group.length === 0) continue;
    const line1 = `${plural(group.length, 'app')} · ${FOLD_LABEL[s]}`;
    items.push({
      box: {
        id: `${r.key}|in|idle:${s}`, kind: 'idle', h: GEOMETRY.h1, line1, line2: null, badge: null, status: s,
        folds: group.map((c) => c.name),
        readout: {
          title: line1,
          facts: group.map((c) => ({
            k: 'Member',
            v: `${c.name} · ${c.tokens === 0 ? 'no token issued' : c.lifetimeUses === null ? 'tokens not read' : `${fmt(c.lifetimeUses)} token uses, last ${c.lastUsed ?? 'never'}`}`,
            source: null,
          })),
        },
      },
      weight: IDLE_W,
      style: STYLE[s],
      label: null,
      figure: null,
    });
  }
  if (r.salesforceApps.length > 0) {
    const inUse = r.salesforceApps.filter((c) => c.status === 'inUse');
    const logins = inUse.reduce((n, c) => n + c.logins90d, 0);
    const line1 = `Salesforce's own apps (${r.salesforceApps.length})`;
    items.push({
      box: {
        id: `${r.key}|in|sf`, kind: 'salesforceApps', h: GEOMETRY.h2, line1, line2: `${inUse.length} in use`, badge: null,
        status: inUse.length > 0 ? 'inUse' : 'configuredOnly',
        folds: r.salesforceApps.map((c) => c.name),
        readout: {
          title: line1,
          facts: r.salesforceApps.map((c) => ({
            k: 'Member',
            v: `${c.name} · ${c.salesforceKind?.text ?? ''} · ${EVIDENCE[c.status]}${c.logins90d > 0 ? `, ${fmt(c.logins90d)} logins` : ''}`,
            source: 'from the Salesforce app catalogue',
          })),
        },
      },
      weight: inUse.length > 0 ? weight(logins, m.inboundScaleMax) : IDLE_W,
      style: inUse.length > 0 ? 'solid' : 'dashed',
      label: null,
      figure: inUse.length > 0 ? fmt(logins) : null,
    });
  }
  return items;
}

function destinationItems(r: MapRow, m: IntegrationMap, outMax: number): Item[] {
  const items: Item[] = [];
  for (const c of r.outbound.filter((x) => x.status === 'inUse')) {
    const plain = c.context?.plain?.text ?? null;
    const kind = c.context?.systemKind?.text ?? null;
    const label = c.data && c.data.objects.length > 0 ? verbs(c.data, PER_VERB) : null;
    const line1 = plain ?? c.endpoint;
    const line2 = [plain ? c.endpoint : null, kind].filter((s): s is string => s !== null).join(' · ') || null;
    items.push({
      box: {
        id: `${r.key}|out|${c.destinationType}:${c.endpoint}`, kind: 'destination', h: heightFor(line2, label),
        line1, line2, badge: null, status: 'inUse', folds: [],
        readout: { title: c.endpoint, facts: destinationFacts(c, m) },
      },
      weight: weight(c.edges, outMax),
      style: 'solid',
      label,
      figure: fmt(c.edges),
    });
  }
  const idle = r.outbound.filter((x) => x.status !== 'inUse');
  if (idle.length > 0) {
    const line1 = `${idle.length} configured · no caller found`;
    items.push({
      box: {
        id: `${r.key}|out|idle`, kind: 'idle', h: GEOMETRY.h1, line1, line2: null, badge: null, status: 'configuredOnly',
        folds: idle.map((c) => c.endpoint),
        readout: {
          title: line1,
          facts: idle.map((c) => ({
            k: 'Member',
            v: [c.endpoint, c.context?.plain?.text, c.context?.systemKind?.text].filter(Boolean).join(' · '),
            source: c.context?.plain ? sourceOf(c.destinationType, c.context.plain) : null,
          })),
        },
      },
      weight: IDLE_W,
      style: 'dashed',
      label: null,
      figure: null,
    });
  }
  if (r.unresolved.length > 0) {
    const line1 = `${plural(r.unresolved.length, 'call')} · destination not named`;
    items.push({
      box: {
        id: `${r.key}|out|unres`, kind: 'unresolved', h: GEOMETRY.h1, line1, line2: null, badge: null, status: null,
        folds: r.unresolved.map((u) => u.via.map((h) => h.name).join(' › ')),
        readout: {
          title: line1,
          facts: [
            { k: 'What this is', v: 'A call was found, but it names no Named Credential or Remote Site, so there is nothing to draw it to.', source: null },
            ...r.unresolved.map(unresolvedFacts),
          ],
        },
      },
      weight: IDLE_W,
      style: 'unresolved',
      label: null,
      figure: null,
    });
  }
  return items;
}

function productBox(r: MapRow): Omit<LBox, 'x' | 'y' | 'w' | 'h' | 'row'> {
  const name = r.kind === 'org' ? 'Org-wide' : r.key;
  const facts: ReadoutFact[] = [];
  if (r.plain) facts.push({ k: 'What it is', v: r.plain.text, source: sourceOf('product', r.plain) });
  if (r.candidates.length > 1) facts.push({ k: 'Could be', v: r.candidates.join(' · '), source: 'apps whose name matches the product' });
  facts.push({ k: 'Callers in use', v: fmt(r.inUseIn), source: null });
  facts.push({ k: 'Destinations in use', v: fmt(r.inUseOut), source: null });
  const all = [...r.inbound, ...r.salesforceApps, ...r.outbound];
  facts.push({ k: 'Configured, no use found', v: fmt(all.filter((c) => c.status === 'configuredOnly').length), source: null });
  const unchecked = all.filter((c) => c.status === 'unverified').length;
  if (unchecked > 0) facts.push({ k: 'Use could not be checked', v: fmt(unchecked), source: null });
  if (r.unresolved.length > 0) facts.push({ k: 'Calls with no destination named', v: fmt(r.unresolved.length), source: null });
  if (r.twoWay) facts.push({ k: 'Both directions', v: 'Called into and calls out. Not a claim that both are one system.', source: null });
  return {
    id: `${r.key}|p`,
    kind: r.kind === 'org' ? 'org' : 'product',
    line1: r.plain?.text ?? name,
    line2: r.plain ? name : null,
    badge: `${r.inUseIn} in · ${r.inUseOut} out in use`,
    status: null,
    folds: [],
    readout: { title: name, facts },
  };
}

/** Stack items in a column, centred on the row's middle. */
function stack(items: Item[], mid: number): number[] {
  const total = items.reduce((n, it) => n + it.box.h, 0) + Math.max(0, items.length - 1) * GEOMETRY.gap;
  let y = mid - total / 2;
  return items.map((it) => {
    const top = y;
    y += it.box.h + GEOMETRY.gap;
    return top;
  });
}

const columnHeight = (items: Item[]): number =>
  items.reduce((n, it) => n + it.box.h, 0) + Math.max(0, items.length - 1) * GEOMETRY.gap;

export function layoutIntegrationMap(m: IntegrationMap): MapLayout {
  const G = GEOMETRY;
  const outMax = Math.max(0, ...m.rows.flatMap((r) => r.outbound.filter((c) => c.status === 'inUse').map((c) => c.edges)));
  const boxes: LBox[] = [];
  const lines: LLine[] = [];
  const rows: MapLayout['rows'] = [];

  let y: number = G.top;
  for (const r of m.rows) {
    const left = callerItems(r, m);
    const right = destinationItems(r, m, outMax);
    const h = Math.max(columnHeight(left), columnHeight(right), G.productTall) + G.pad * 2;
    const mid = y + h / 2;
    rows.push({ key: r.key, y, h });

    const p = productBox(r);
    const ph = p.line1.length > G.productChars ? G.productTall : G.product;
    const pBox: LBox = { ...p, x: G.pL, y: mid - ph / 2, w: G.pR - G.pL, h: ph, row: r.key };

    stack(left, mid).forEach((top, i) => {
      const it = left[i];
      boxes.push({ ...it.box, x: G.inL, y: top, w: G.inR - G.inL, row: r.key });
      const cy = top + it.box.h / 2;
      lines.push({
        from: it.box.id, to: pBox.id, row: r.key, weight: it.weight, style: it.style, label: it.label, figure: it.figure,
        points: [[G.inR, cy], [G.busL, cy], [G.busL, mid], [G.pL, mid]],
      });
    });
    boxes.push(pBox);
    stack(right, mid).forEach((top, i) => {
      const it = right[i];
      boxes.push({ ...it.box, x: G.outL, y: top, w: G.outR - G.outL, row: r.key });
      const cy = top + it.box.h / 2;
      lines.push({
        from: pBox.id, to: it.box.id, row: r.key, weight: it.weight, style: it.style, label: it.label, figure: it.figure,
        points: [[G.pR, mid], [G.busR, mid], [G.busR, cy], [G.outL, cy]],
      });
    });
    y += h;
  }
  return { width: G.width, height: y, rows, boxes, lines };
}
