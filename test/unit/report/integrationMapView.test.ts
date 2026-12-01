// test/unit/report/integrationMapView.test.ts
import { renderIntegrationMap } from '../../../src/report/integrationMapView.js';
import { buildIntegrationMap, type IntegrationMap, type MapRow } from '../../../src/anatomy/view/integrationMap.js';
import { artifacts } from '../anatomy/fixtures/input.js';

const cell = (name: string, logins90d: number, status: 'inUse' | 'configuredOnly' | 'unverified' = 'inUse') => ({
  name, logins90d, tokens: 1, lifetimeUses: 10, lastUsed: '2026-11-20', status, configured: true, salesforceKind: null,
});
const out = (endpoint: string, status: 'inUse' | 'configuredOnly' = 'inUse') => ({
  endpoint, status, via: [{ type: 'NamedCredential' as const, name: endpoint }], edges: 1,
  destinationType: 'NamedCredential' as const, context: null, data: null, startedBy: [],
});
const map = (rows: MapRow[], over: Partial<IntegrationMap> = {}): IntegrationMap => ({
  rows, idleProducts: 0, unresolved: [],
  inboundScaleMax: Math.max(0, ...rows.flatMap((r) => r.inbound.map((c) => c.logins90d))),
  inboundRead: true, tokensRead: true, loginsRead: true, connectedAppsRead: true, dataRead: true, empty: false, ...over,
});
const extras = { plain: null, candidates: [], inUseIn: 0, inUseOut: 0, salesforceApps: [], unresolved: [] };
const orgRow = (over: Partial<MapRow> = {}): MapRow => ({ key: 'org', kind: 'org', inbound: [], outbound: [], twoWay: false, ...extras, ...over });

describe('renderIntegrationMap', () => {
  it('renders byte-identical output for the same map', async () => {
    const m = buildIntegrationMap(await artifacts());
    expect(renderIntegrationMap(m)).toBe(renderIntegrationMap(m));
  });

  it('escapes org strings everywhere, including the embedded data', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('<img src=x onerror=1>', 5)] })]));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
  });

  it('truncates long names on the canvas with the full name in a title', () => {
    const long = 'A'.repeat(120);
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell(long, 5)] })]));
    expect(html).toContain(`<title>${long}</title>`);
    expect(html).toMatch(/>A{10,40}…</);
  });

  it('uses cadmium only for selection', async () => {
    const html = renderIntegrationMap(buildIntegrationMap(await artifacts()));
    const uses = html.split('#F2C200').length - 1;
    expect(uses).toBeGreaterThan(0);
    for (const m of html.matchAll(/([^{}]*)\{[^{}]*#F2C200[^{}]*\}/g)) expect(m[1]).toContain('.sel');
    expect([...html.matchAll(/([^{}]*)\{[^{}]*#F2C200[^{}]*\}/g)]).toHaveLength(uses);
  });

  it('prints the number beside every inbound bar', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Big', 14522), cell('Small', 3)] })]));
    const pairs = [...html.matchAll(/<rect class="bar"[^>]*\/><text class="fig"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(pairs).toEqual(['14,522', '3']);
  });

  it('marks two-way product rows ⇄ and the rest →', () => {
    const html = renderIntegrationMap(map([
      { key: 'ACME', kind: 'product', inbound: [cell('ACME App', 4)], outbound: [out('ACME_NC')], twoWay: true, ...extras },
      { key: 'BETA', kind: 'product', inbound: [], outbound: [out('BETA_NC')], twoWay: false, ...extras },
      orgRow({ outbound: [out('Org_NC')] }),
    ]));
    expect([...html.matchAll(/class="dir"[^>]*>([⇄→])</g)].map((m) => m[1])).toEqual(['⇄', '→', '→']);
  });

  it('says so in words when there is no integration at all', () => {
    const html = renderIntegrationMap(map([orgRow()], { empty: true }));
    expect(html).toContain('No integration found in either direction.');
    expect(html).not.toContain('<svg');
  });

  it('says inbound was not read rather than drawing no callers', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('Org_NC')] })], { inboundRead: false }));
    expect(html).toContain('Inbound callers not read. See coverage above.');
  });

  it('labels unverified apps', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Quiet', 0, 'unverified')] })]));
    expect(html).toContain('UNVERIFIED');
  });

  it('grows with its rows, and never stacks two rows on one line', () => {
    const small = renderIntegrationMap(map([orgRow({ inbound: [cell('One', 1)] })]));
    const inbound = Array.from({ length: 45 }, (_, i) => cell(`App ${i}`, i));
    const outbound = Array.from({ length: 120 }, (_, i) => out(`NC_${i}`));
    const big = renderIntegrationMap(map([orgRow({ inbound, outbound })]));
    const height = (h: string) => Number(/viewBox="0 0 \d+ (\d+(?:\.\d+)?)"/.exec(h)![1]);
    expect(height(big)).toBeGreaterThan(height(small));
    const ys = [...big.matchAll(/<text class="(?:name|dest)"[^>]* y="([\d.]+)"/g)].map((m) => m[1]);
    const inYs = [...big.matchAll(/<text class="name"[^>]* y="([\d.]+)"/g)].map((m) => m[1]);
    expect(new Set(inYs).size).toBe(45);
    expect(ys.length).toBe(165);
  });

  it('lists calls with no destination named', () => {
    const html = renderIntegrationMap(map([orgRow()], {
      unresolved: [{ caller: 'ACME', via: [{ type: 'ApexClass', name: 'AcmeSync' }], detection: 'apexCallout' }],
    }));
    expect(html).toContain('Calls with no destination named (1)');
    expect(html).toContain('AcmeSync');
  });

  it('counts idle products in one line', () => {
    const html = renderIntegrationMap(map([orgRow({ outbound: [out('X')] })], { idleProducts: 4 }));
    expect(html).toContain('4 products with no integration found');
  });

  it('references nothing outside the file', async () => {
    const html = renderIntegrationMap(buildIntegrationMap(await artifacts()));
    expect(html).not.toMatch(/(?:src|href)="https?:|url\(https?:/);
  });

  it('labels the scale at its ends only, so the figures never collide', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Big', 25965), cell('Mid', 12983)] })]));
    expect([...html.matchAll(/<text class="tick"[^>]*>([\d,]+)</g)].map((m) => m[1])).toEqual(['0', '25,965']);
  });

  it('lists configured apps that never held a token compactly, every name kept', () => {
    const never = (name: string) => ({ ...cell(name, 0, 'configuredOnly'), tokens: 0, lifetimeUses: 0, lastUsed: null });
    const names = Array.from({ length: 12 }, (_, i) => `Stock App ${i}`);
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Live', 5), ...names.map(never)] })]));
    expect(html).toContain('NEVER ISSUED A TOKEN (12)');
    for (const n of names) expect(html).toContain(n);
    expect([...html.matchAll(/<text class="never"/g)].length).toBeLessThan(12);
  });

  it('packs never-issued names to the width of the column', () => {
    const never = (name: string) => ({ ...cell(name, 0, 'configuredOnly'), tokens: 0, lifetimeUses: 0, lastUsed: null });
    const names = Array.from({ length: 30 }, (_, i) => `App${String(i).padStart(2, '0')}`);
    const html = renderIntegrationMap(map([orgRow({ inbound: names.map(never) })]));
    const lines = [...html.matchAll(/<text class="never[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1]);
    // 376px of column at the 10.5px face's ~5.6px advance fits 67 characters, eight "App00 · "
    // names a line: four lines for thirty. Measured at the 11px advance it packed seven, five lines.
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(67);
  });

  it('keeps the readout above the map and pinned while it scrolls', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('One', 1)] })]));
    expect(html.indexOf('id="imap-readout"')).toBeLessThan(html.indexOf('<svg'));
    expect(html).toMatch(/\.imap-readout\{[^}]*position:sticky/);
  });

  it('pins the readout only while the map is on screen', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('One', 1)] })]));
    const frame = /<div class="imap-frame">([\s\S]*?)<\/div>\s*<\/div>/.exec(html);
    expect(frame?.[1]).toContain('id="imap-readout"');
    expect(frame?.[1]).toContain('<svg');
    expect(html.indexOf('Calls with no destination named')).toBe(-1);
  });

  it('scrolls the unresolved table inside its own frame on a narrow screen', () => {
    const html = renderIntegrationMap(map([orgRow()], {
      unresolved: [{ caller: 'ACME', via: [{ type: 'ApexClass', name: 'Omnistudio.DocumentServiceGateway' }], detection: 'remoteActionChain' }],
    }));
    expect(html).toMatch(/<div style="overflow-x:auto"><table>/);
  });

  it('says tokens were not read, not filtered, when the token read was refused', () => {
    const unread = { ...cell('Quiet', 0, 'unverified'), tokens: null, lifetimeUses: null, lastUsed: null };
    const html = renderIntegrationMap(map([orgRow({ inbound: [unread] })], { tokensRead: false }));
    expect(html).toContain('OAUTH TOKENS NOT READ');
    expect(html).toContain('tokens not read');
    expect(html).not.toContain('cannot see every user');
  });

  it('says logins were not read', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Quiet', 0, 'unverified')] })], { loginsRead: false }));
    expect(html).toContain('OAUTH LOGINS NOT READ');
  });

  it('still lists callers seen in logins when the Connected App and token reads failed', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('Login Only', 900)] })], { inboundRead: false, tokensRead: false, connectedAppsRead: false }));
    expect(html).toContain('Inbound callers not read. See coverage above.');
    expect(html).toContain('Login Only');
  });

  it('gives every destination its evidence on hover', () => {
    const cellOut = { endpoint: 'ACME_NC', status: 'inUse' as const, via: [{ type: 'OmniProcess' as const, name: 'Acme_Proc' }, { type: 'ApexClass' as const, name: 'AcmeSync' }], edges: 2, destinationType: 'NamedCredential' as const, context: null, data: null, startedBy: [] };
    const html = renderIntegrationMap(map([orgRow({ outbound: [cellOut] })]));
    expect(html).toMatch(/<title>ACME_NC · 2 calls · traced via Acme_Proc › AcmeSync<\/title>/);
  });

  it('puts lifetime token uses in the readout', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [cell('A', 5), cell('B', 1)] })]));
    expect(html).toContain('20 lifetime token uses');
  });

  it('does not call an app unmatched when Connected Apps were not read', () => {
    const html = renderIntegrationMap(map([orgRow({ inbound: [{ ...cell('Seen', 4), configured: false }] })], { connectedAppsRead: false }));
    expect(html).not.toContain('not matched to a configured app');
    expect(html).toContain('Connected Apps not read');
  });
});
