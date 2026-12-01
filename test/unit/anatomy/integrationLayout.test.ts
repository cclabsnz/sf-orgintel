// test/unit/anatomy/integrationLayout.test.ts
import { describe, it, expect } from '@jest/globals';
import { layoutIntegrationMap, type LBox } from '../../../src/anatomy/view/integrationLayout.js';
import { buildIntegrationMap, type InboundCell, type IntegrationMap, type MapRow, type OutboundCell } from '../../../src/anatomy/view/integrationMap.js';
import type { ContextText, EdgeData } from '../../../src/anatomy/types.js';
import { artifacts } from './fixtures/input.js';

const caller = (name: string, over: Partial<InboundCell> = {}): InboundCell => ({
  name, logins90d: 10, tokens: 1, lifetimeUses: 5, lastUsed: '2026-11-20', status: 'inUse', configured: true,
  salesforceKind: null, ...over,
});
const dest = (endpoint: string, over: Partial<OutboundCell> = {}): OutboundCell => ({
  endpoint, status: 'inUse', via: [{ type: 'NamedCredential', name: endpoint }], edges: 1,
  destinationType: 'NamedCredential', context: null, data: null, startedBy: [], ...over,
});
const row = (key: string, over: Partial<MapRow> = {}): MapRow => ({
  key, kind: key === 'org' ? 'org' : 'product', inbound: [], outbound: [], twoWay: false,
  plain: null, candidates: [], inUseIn: 0, inUseOut: 0, salesforceApps: [], unresolved: [], ...over,
});
const map = (rows: MapRow[], over: Partial<IntegrationMap> = {}): IntegrationMap => ({
  rows, idleProducts: 0, unresolved: rows.flatMap((r) => r.unresolved),
  inboundScaleMax: Math.max(0, ...rows.flatMap((r) => r.inbound.map((c) => c.logins90d))),
  inboundRead: true, tokensRead: true, loginsRead: true, connectedAppsRead: true, dataRead: true, empty: false, ...over,
});
const plain = (text: string, source: ContextText['source'] = 'orgDescription'): ContextText => ({ text, source });
const data = (...objects: Array<[string, string | null, boolean, boolean]>): EdgeData => ({
  objects: objects.map(([name, label, reads, writes]) => ({ name, label, reads, writes })),
  fromClasses: ['AcmeConnector', 'AcmeHelper'],
  approximate: true,
});
const box = (boxes: LBox[], id: string): LBox => {
  const b = boxes.find((x) => x.id === id);
  if (!b) throw new Error(`no box ${id}; have ${boxes.map((x) => x.id).join(', ')}`);
  return b;
};
const fact = (b: LBox, k: string) => b.readout.facts.find((f) => f.k === k);

describe('layoutIntegrationMap: words on boxes', () => {
  it('leads with plain language and keeps the API name beneath', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('ACME_OG', {
      context: { type: 'NamedCredential', name: 'ACME_OG', plain: plain('Acme order gateway', 'orgLabel'), systemKind: null, domain: null },
    })] })]));
    const b = box(l.boxes, 'org|out|NamedCredential:ACME_OG');
    expect([b.line1, b.line2]).toEqual(['Acme order gateway', 'ACME_OG']);
  });

  it('shows the API name alone when the org says nothing', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('ACME_OG')] })]));
    const b = box(l.boxes, 'org|out|NamedCredential:ACME_OG');
    expect([b.line1, b.line2]).toEqual(['ACME_OG', null]);
  });

  it('adds the system kind to a destination\'s API line', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('ACME_OG', {
      context: { type: 'NamedCredential', name: 'ACME_OG', plain: null, systemKind: plain('MuleSoft CloudHub', 'catalogue'), domain: 'cloudhub.io' },
    })] })]));
    const b = box(l.boxes, 'org|out|NamedCredential:ACME_OG');
    expect([b.line1, b.line2]).toEqual(['ACME_OG', 'MuleSoft CloudHub']);
    const withPlain = layoutIntegrationMap(map([row('org', { outbound: [dest('ACME_OG', {
      context: { type: 'NamedCredential', name: 'ACME_OG', plain: plain('Acme gateway'), systemKind: plain('MuleSoft CloudHub', 'catalogue'), domain: null },
    })] })]));
    expect(box(withPlain.boxes, 'org|out|NamedCredential:ACME_OG').line2).toBe('ACME_OG · MuleSoft CloudHub');
  });

  it('puts the product\'s plain line first and counts only what is in use', () => {
    const l = layoutIntegrationMap(map([row('ACME', { plain: plain('Order capture'), inUseIn: 1, inUseOut: 2, outbound: [dest('A'), dest('B')] }), row('org')]));
    const b = box(l.boxes, 'ACME|p');
    expect([b.line1, b.line2, b.badge]).toEqual(['Order capture', 'ACME', '1 in · 2 out in use']);
  });
});

describe('layoutIntegrationMap: product boxes', () => {
  it('grows a product box to give a long plain line two lines', () => {
    const l = layoutIntegrationMap(map([row('ACME', { plain: plain('Acme Order Capture And Fulfilment'), outbound: [dest('A')] }), row('ZED', { plain: plain('Zed'), outbound: [dest('B')] })]));
    expect([box(l.boxes, 'ACME|p').h, box(l.boxes, 'ZED|p').h]).toEqual([72, 58]);
  });
});

describe('layoutIntegrationMap: folding', () => {
  it('folds idle callers per evidence and idle destinations into one box each, keeping in-use items apart', () => {
    const l = layoutIntegrationMap(map([row('org', {
      inbound: [caller('Live'), caller('Idle1', { status: 'configuredOnly' }), caller('Idle2', { status: 'configuredOnly' }), caller('Unsure', { status: 'unverified' })],
      outbound: [dest('Used'), dest('Spare1', { status: 'configuredOnly' }), dest('Spare2', { status: 'configuredOnly' })],
    })]));
    expect(l.boxes.filter((b) => b.row === 'org' && b.kind !== 'org').map((b) => [b.id, b.kind, b.folds.length])).toEqual([
      ['org|in|Live', 'caller', 0],
      ['org|in|idle:configuredOnly', 'idle', 2],
      ['org|in|idle:unverified', 'idle', 1],
      ['org|out|NamedCredential:Used', 'destination', 0],
      ['org|out|idle', 'idle', 2],
    ]);
    expect(box(l.boxes, 'org|in|idle:configuredOnly').line1).toBe('2 apps · no use found');
    expect(box(l.boxes, 'org|out|idle').line1).toBe('2 configured · no caller found');
  });

  it('folds Salesforce\'s own apps into one box', () => {
    const l = layoutIntegrationMap(map([row('org', {
      salesforceApps: [caller('Salesforce CLI', { salesforceKind: plain('Salesforce developer tool', 'catalogue') }), caller('Workbench')],
    })]));
    const b = box(l.boxes, 'org|in|sf');
    expect([b.kind, b.line1, b.folds.length]).toEqual(['salesforceApps', "Salesforce's own apps (2)", 2]);
  });

  it('puts unnamed calls in one hatched box on their row', () => {
    const l = layoutIntegrationMap(map([row('ACME', {
      unresolved: [{ caller: 'ACME', via: [{ type: 'OmniProcess', name: 'AcmeP' }], detection: 'remoteActionChain' }],
    }), row('org')]));
    const b = box(l.boxes, 'ACME|out|unres');
    expect([b.kind, b.line1]).toEqual(['unresolved', '1 call · destination not named']);
    expect(l.lines.find((x) => x.to === b.id)?.style).toBe('unresolved');
  });

  it('says how an unnamed call was found in words, not detection codes', () => {
    const l = layoutIntegrationMap(map([row('org', {
      unresolved: [{ caller: null, via: [{ type: 'OmniProcess', name: 'P' }, { type: 'ApexClass', name: 'C' }], detection: 'remoteActionChain' }],
    })]));
    const members = box(l.boxes, 'org|out|unres').readout.facts.filter((f) => f.k === 'Member').map((f) => f.v);
    expect(members).toEqual(['P › C · found through a Remote Action']);
  });

  it('lists every folded member in the readout', () => {
    const l = layoutIntegrationMap(map([row('org', {
      inbound: Array.from({ length: 30 }, (_, i) => caller(`Idle ${i}`, { status: 'configuredOnly', tokens: 0 })),
    })]));
    expect(box(l.boxes, 'org|in|idle:configuredOnly').readout.facts.filter((f) => f.k === 'Member')).toHaveLength(30);
  });
});

describe('layoutIntegrationMap: lines', () => {
  it('styles lines by evidence and weighs them by use', () => {
    const l = layoutIntegrationMap(map([row('org', {
      inbound: [caller('Big', { logins90d: 100 }), caller('Small', { logins90d: 1 }), caller('Idle', { status: 'configuredOnly' })],
    })]));
    const by = (to: string) => l.lines.find((x) => x.from === to)!;
    expect(by('org|in|Big').style).toBe('solid');
    expect(by('org|in|Big').weight).toBeCloseTo(9, 5);
    expect(by('org|in|Small').weight).toBeCloseTo(1.5 + 7.5 * Math.sqrt(0.01), 5);
    expect(by('org|in|idle:configuredOnly').style).toBe('dashed');
  });

  it('labels an in-use line with what its code reads and writes', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('ACME_OG', {
      data: data(['Account', 'Account', true, false], ['Acme_Order__c', 'Acme Order', false, true], ['Zed__c', null, true, true]),
    })] })]));
    expect(l.lines.find((x) => x.to === 'org|out|NamedCredential:ACME_OG')?.label).toBe('reads Account, Zed__c · writes Acme Order, Zed__c');
  });

  it('prints the figure behind every in-use line, and none on a fold', () => {
    const l = layoutIntegrationMap(map([row('org', {
      inbound: [caller('Big', { logins90d: 14522 }), caller('Idle', { status: 'configuredOnly' })],
      outbound: [dest('X', { edges: 3 })],
    })]));
    expect(l.lines.map((x) => x.figure)).toEqual(['14,522', null, '3']);
  });

  it('makes room in the destination box for its data label', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('X', { data: data(['A', 'A', true, false]) }), dest('Y')] })]));
    expect([box(l.boxes, 'org|out|NamedCredential:X').h, box(l.boxes, 'org|out|NamedCredential:Y').h]).toEqual([38, 26]);
  });

  it('shows at most two objects per verb on the canvas', () => {
    const many = data(...['A', 'B', 'C', 'D', 'E'].map((n): [string, string, boolean, boolean] => [n, n, true, false]));
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('X', { data: many })] })]));
    expect(l.lines[0].label).toBe('reads A, B +3');
  });

  it('labels no configured-only line, and no line without data', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('X'), dest('Y', { status: 'configuredOnly', data: data(['A', 'A', true, false]) })] })]));
    expect(l.lines.map((x) => x.label)).toEqual([null, null]);
  });
});

describe('layoutIntegrationMap: readout sources', () => {
  it('says where every statement came from', () => {
    const l = layoutIntegrationMap(map([
      row('ACME', { plain: plain('Order capture'), outbound: [dest('ACME_OG', {
        context: { type: 'NamedCredential', name: 'ACME_OG', plain: plain('Acme gateway', 'orgLabel'), systemKind: plain('MuleSoft CloudHub', 'catalogue'), domain: 'cloudhub.io' },
        data: data(['Account', 'Account', true, false]),
        startedBy: ['AcmeSubmit'],
      })] }),
      row('org', { outbound: [dest('BETA_Feed', { destinationType: 'RemoteProxy', via: [{ type: 'RemoteProxy', name: 'BETA_Feed' }],
        context: { type: 'RemoteProxy', name: 'BETA_Feed', plain: plain('Beta partner feed'), systemKind: null, domain: 'example.org' } })],
        salesforceApps: [caller('Salesforce CLI', { salesforceKind: plain('Salesforce developer tool', 'catalogue') })] }),
    ]));
    expect(fact(box(l.boxes, 'ACME|p'), 'What it is')).toEqual({ k: 'What it is', v: 'Order capture', source: 'from the app description' });
    const og = box(l.boxes, 'ACME|out|NamedCredential:ACME_OG');
    expect(fact(og, 'What it is')?.source).toBe('from the Named Credential label');
    expect(fact(og, 'System')).toEqual({ k: 'System', v: 'MuleSoft CloudHub', source: 'from the sf-orgintel system catalogue' });
    expect(fact(og, 'Domain')?.v).toBe('cloudhub.io');
    expect(fact(og, 'Started by')?.v).toBe('AcmeSubmit');
    expect(fact(og, 'Data')?.v).toBe('reads Account (approximate)');
    expect(fact(og, 'Data')?.source).toBe('derived from Apex: AcmeConnector, AcmeHelper');
    expect(fact(box(l.boxes, 'org|out|RemoteProxy:BETA_Feed'), 'What it is')?.source).toBe('from the Remote Site description');
    expect(fact(box(l.boxes, 'org|in|sf'), 'Member')?.source).toBe('from the Salesforce app catalogue');
  });

  it('shows the chain only when it goes past what starts it', () => {
    const only = layoutIntegrationMap(map([row('org', { outbound: [dest('X', { via: [{ type: 'OmniProcess', name: 'P' }], startedBy: ['P'] })] })]));
    expect(fact(box(only.boxes, 'org|out|NamedCredential:X'), 'Chain')).toBeUndefined();
    const longer = layoutIntegrationMap(map([row('org', { outbound: [dest('X', {
      via: [{ type: 'OmniProcess', name: 'P' }, { type: 'ApexClass', name: 'C' }], startedBy: ['P'] })] })]));
    expect(fact(box(longer.boxes, 'org|out|NamedCredential:X'), 'Chain')?.v).toBe('P › C');
  });

  it('says data was not read only when it was not', () => {
    const one = (dataRead: boolean) =>
      layoutIntegrationMap(map([row('org', { outbound: [dest('X')] })], { dataRead })).boxes.find((b) => b.id === 'org|out|NamedCredential:X')!;
    expect(fact(one(false), 'Data')?.v).toBe('not read');
    expect(fact(one(true), 'Data')).toBeUndefined();
  });

  it('says data was not read when the Apex behind an in-use call could not be read', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('X', {
      via: [{ type: 'OmniProcess', name: 'P' }, { type: 'ApexClass', name: 'Namespaced' }] })] })]));
    expect(fact(box(l.boxes, 'org|out|NamedCredential:X'), 'Data')?.v).toBe('not read');
  });

  it('counts unverified callers apart from those with no use found', () => {
    const l = layoutIntegrationMap(map([row('ACME', {
      inbound: [caller('Idle', { status: 'configuredOnly' }), caller('Unsure', { status: 'unverified' })],
      outbound: [dest('A')], inUseOut: 1,
    }), row('org')]));
    const p = box(l.boxes, 'ACME|p');
    expect(fact(p, 'Configured, no use found')?.v).toBe('1');
    expect(fact(p, 'Use could not be checked')?.v).toBe('1');
  });

  it('lists candidate apps when the product could not be matched to one', () => {
    const l = layoutIntegrationMap(map([row('BETA', { candidates: ['Beta One', 'Beta Two'], outbound: [dest('B')] }), row('org')]));
    expect(fact(box(l.boxes, 'BETA|p'), 'Could be')?.v).toBe('Beta One · Beta Two');
  });

  it('keeps the domain out of every box on the canvas', () => {
    const l = layoutIntegrationMap(map([row('org', { outbound: [dest('X', {
      context: { type: 'NamedCredential', name: 'X', plain: null, systemKind: null, domain: 'example.org' } })] })]));
    for (const b of l.boxes) expect(`${b.line1} ${b.line2 ?? ''} ${b.badge ?? ''}`).not.toContain('example.org');
  });
});

describe('layoutIntegrationMap: geometry', () => {
  it('never overlaps two boxes, and grows with its rows', () => {
    const big = map([row('org', { inbound: Array.from({ length: 40 }, (_, i) => caller(`App ${i}`, { logins90d: i + 1 })) })]);
    const l = layoutIntegrationMap(big);
    expect(l.boxes.filter((b) => b.kind === 'caller')).toHaveLength(40);
    const sorted = [...l.boxes].sort((a, b) => a.x - b.x || a.y - b.y);
    for (const a of sorted) {
      for (const b of sorted) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
    expect(l.height).toBeGreaterThan(40 * 26);
  });

  it('is deterministic', async () => {
    const m = buildIntegrationMap(await artifacts());
    expect(layoutIntegrationMap(m)).toEqual(layoutIntegrationMap(m));
  });
});
