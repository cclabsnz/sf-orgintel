// test/unit/report/integrationMapView.test.ts
import { describe, it, expect } from '@jest/globals';
import { renderIntegrationMap } from '../../../src/report/integrationMapView.js';
import { buildIntegrationMap, type InboundCell, type IntegrationMap, type MapRow, type OutboundCell } from '../../../src/anatomy/view/integrationMap.js';
import { artifacts } from '../anatomy/fixtures/input.js';

const cell = (name: string, logins90d: number, status: InboundCell['status'] = 'inUse', over: Partial<InboundCell> = {}): InboundCell => ({
  name, logins90d, tokens: 1, lifetimeUses: 10, lastUsed: '2026-11-20', status, configured: true, salesforceKind: null, ...over,
});
const out = (endpoint: string, over: Partial<OutboundCell> = {}): OutboundCell => ({
  endpoint, status: 'inUse', via: [{ type: 'NamedCredential', name: endpoint }], edges: 1,
  destinationType: 'NamedCredential', context: null, data: null, startedBy: [], ...over,
});
const extras = { plain: null, candidates: [], inUseIn: 0, inUseOut: 0, salesforceApps: [], unresolved: [] };
const orgRow = (over: Partial<MapRow> = {}): MapRow => ({ key: 'org', kind: 'org', inbound: [], outbound: [], twoWay: false, ...extras, ...over });
const map = (rows: MapRow[], over: Partial<IntegrationMap> = {}): IntegrationMap => ({
  rows, idleProducts: 0, unresolved: rows.flatMap((r) => r.unresolved),
  inboundScaleMax: Math.max(0, ...rows.flatMap((r) => r.inbound.map((c) => c.logins90d))),
  inboundRead: true, tokensRead: true, loginsRead: true, connectedAppsRead: true, dataRead: true, empty: false, ...over,
});
/** The readouts embedded for the script, parsed back. */
const readouts = (html: string): Array<{ title: string; facts: Array<{ k: string; v: string; source: string | null }> }> =>
  JSON.parse(/<script type="application\/json" id="imap-data">([^<]*)<\/script>/.exec(html)![1]);

describe('renderIntegrationMap', () => {
  it('renders byte-identical output for the same map', async () => {
    const m = buildIntegrationMap(await artifacts());
    expect(renderIntegrationMap(m)).toBe(renderIntegrationMap(m));
  });

  it('escapes org strings everywhere, including the embedded data', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('<img src=x onerror=1>', 5)], outbound: [out('X', {
      context: { type: 'NamedCredential', name: 'X', plain: { text: '<script>alert(1)</script>', source: 'orgDescription' }, systemKind: null, domain: null },
    })] })]));
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('truncates long text on the canvas, with the whole of it in a title and the readout', () => {
    const long = `Order capture ${'and more '.repeat(220)}`.trim();
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('X', {
      context: { type: 'NamedCredential', name: 'X', plain: { text: long, source: 'orgDescription' }, systemKind: null, domain: null },
    })] })]));
    expect(html).toMatch(/>Order capture and more[^<]{0,60}…</);
    expect(html).toContain(`<title>${long} · X</title>`);
    expect(readouts(html).some((r) => r.facts.some((f) => f.v === long))).toBe(true);
  });

  it('uses cadmium in exactly one rule, and that rule is selection', async () => {
    const html = renderIntegrationMap(buildIntegrationMap(await artifacts()));
    const rules = [...html.matchAll(/([^{}]*)\{[^{}]*#F2C200[^{}]*\}/g)];
    expect(rules).toHaveLength(1);
    expect(rules[0][1]).toContain('.sel');
    expect(html.split('#F2C200').length - 1).toBe(1);
  });

  it('shows no URL', async () => {
    const html = renderIntegrationMap(buildIntegrationMap(await artifacts()));
    const withoutSvgNamespace = html.split('http://www.w3.org/2000/svg').join('');
    expect(withoutSvgNamespace).not.toContain('http://');
    expect(withoutSvgNamespace).not.toContain('https://');
  });

  it('says so in words when there is no integration at all', () => {
    const html = renderIntegrationMap(map([orgRow()], { empty: true }));
    expect(html).toContain('No integration found in either direction.');
    expect(html).not.toContain('<svg');
  });

  it('says what was not read rather than drawing nothing', () => {
    expect(renderIntegrationMap(map([orgRow()], { inboundRead: false, connectedAppsRead: false, tokensRead: false })))
      .toContain('Inbound callers were not read');
    expect(renderIntegrationMap(map([orgRow({ inbound: [cell('A', 0, 'unverified', { tokens: null })] })], { tokensRead: false })))
      .toContain('OAuth tokens were not read');
    expect(renderIntegrationMap(map([orgRow()], { loginsRead: false }))).toContain('OAuth logins were not read');
    expect(renderIntegrationMap(map([orgRow()], { dataRead: false }))).toContain('data the calls touch was not read');
  });

  it('draws no empty second line when the org says nothing', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('A', 3)], outbound: [out('B')] })]));
    expect(html).not.toMatch(/<text[^>]*>\s*<\/text>/);
    expect(html).not.toMatch(/unknown/i);
  });

  it('draws a data label on an in-use line', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('X', {
      data: { objects: [{ name: 'Acme_Order__c', label: 'Acme Order', reads: false, writes: true }], fromClasses: ['A'], approximate: true },
    })] })]));
    expect(html).toContain('>writes Acme Order<');
  });

  it('counts idle products in one line', () => {
    expect(renderIntegrationMap(map([orgRow({ outbound: [out('X')] })], { idleProducts: 3 })))
      .toContain('3 products with no integration found.');
  });

  it('makes every box reachable by keyboard', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('A', 3)], outbound: [out('B')] })]));
    const boxes = [...html.matchAll(/<g class="b [^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(boxes.length).toBe(3);
    for (const b of boxes) {
      expect(b).toContain('tabindex="0"');
      expect(b).toContain('role="button"');
      expect(b).toMatch(/aria-label="[^"]+"/);
    }
    expect(html).toContain("e.key==='Enter'||e.key===' '");
    expect(html).toContain("e.key==='Escape'");
  });

  it('breaks out of the report column so destinations are never scrolled away', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]));
    expect(html).toMatch(/\.imap-frame\{[^}]*width:min\(calc\(100vw - 32px\),1440px\)/);
    expect(html).toMatch(/\.imap-frame\{[^}]*margin:12px 0 12px calc\(50% - min\(50vw - 16px,720px\)\)/);
  });

  it('wraps a long product line rather than cutting it', () => {
    const html = renderIntegrationMap(map([
      { key: 'ACME', kind: 'product', inbound: [], outbound: [out('A')], twoWay: false, ...extras,
        plain: { text: 'Acme Order Capture And Fulfilment', source: 'orgDescription' } },
      orgRow(),
    ]));
    expect(html).toContain('>Acme Order Capture<');
    expect(html).toContain('>And Fulfilment<');
  });

  it('lets selection dim the other rows after the entrance has played', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]));
    expect(html).toMatch(/animation:imap-in [^;}]*backwards/);
    expect(html).not.toMatch(/animation:imap-in [^;}]*both/);
  });

  it('opens the readout on a summary of the whole map', () => {
    const html = renderIntegrationMap(map([
      { key: 'ACME', kind: 'product', inbound: [], outbound: [out('A')], twoWay: false, ...extras, inUseOut: 1 },
      orgRow({ inbound: [cell('C', 4)], inUseIn: 1, unresolved: [{ caller: null, via: [], detection: 'remoteActionChain' }] }),
    ]));
    const readout = /<div class="imap-readout"[^>]*>([\s\S]*?)<\/div>\n<\/div>/.exec(html)![1];
    expect(readout).toContain('Products that integrate');
    expect(readout).toMatch(/Callers in use<\/div><div class="ro-v">1</);
    expect(readout).toMatch(/Destinations in use<\/div><div class="ro-v">1</);
    expect(readout).toMatch(/Calls with no destination named<\/div><div class="ro-v">1</);
  });

  it('tells a phone reader the map scrolls sideways', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]));
    expect(html).toContain('Scroll sideways for products and destinations');
    expect(html).toMatch(/\.imap-hint\{display:none\}/);
    expect(html).toMatch(/@media \(max-width:820px\)\{[^@]*\.imap-hint\{display:block/);
  });

  it('lets a long API name break after its underscores in the readout title', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('ACME_Order_Gateway')] })]));
    expect(readouts(html).find((r) => r.title.startsWith('ACME'))?.title).toBe('ACME_\u200bOrder_\u200bGateway');
  });

  it('honours reduced motion', () => {
    expect(renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]))).toContain('prefers-reduced-motion');
  });

  it('keeps the readout pinned beside the map', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]));
    expect(html).toMatch(/\.imap-readout[^{]*\{[^}]*position:sticky/);
    expect(html).toContain('aria-live="polite"');
  });

  it('references nothing outside the file', async () => {
    const html = renderIntegrationMap(buildIntegrationMap(await artifacts()));
    expect(html).not.toMatch(/\b(src|href)="(https?:)?\/\//);
    expect(html).not.toMatch(/@import|url\((?!#)/);
  });

  it('explains its marks in a legend', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('B')] })]));
    for (const s of ['In use', 'Configured, no use found', 'Use not checkable', 'Destination not named']) expect(html).toContain(s);
  });
});
