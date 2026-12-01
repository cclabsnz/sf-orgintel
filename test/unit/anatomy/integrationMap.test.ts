// test/unit/anatomy/integrationMap.test.ts
import { buildIntegrationMap } from '../../../src/anatomy/view/integrationMap.js';
import type { AnatomyArtifact, InboundApp, IntegrationEdge, Product } from '../../../src/anatomy/types.js';
import { artifacts } from './fixtures/input.js';

const product = (key: string): Product => ({ key, label: key, source: 'app', componentCount: 1, prefixes: [key] });

const inApp = (over: Partial<InboundApp>): InboundApp => ({
  name: 'X', configured: true, tokens: 1, lifetimeUses: 1, lastUsed: '2026-11-20',
  logins90d: 0, product: null, status: 'inUse', ...over,
});

const ncEdge = (from: string | null, nc: string, detection: IntegrationEdge['detection'] = 'namedCredential'): IntegrationEdge => ({
  endpoint: `callout:${nc}`, from, via: [{ type: 'NamedCredential', name: nc }], detection,
  attribution: from ? 'prefixMatch' : 'unattributed',
});

const base = (over: Partial<AnatomyArtifact>): AnatomyArtifact => ({
  version: 2,
  provenance: { generatedAt: '2026-11-29T00:00:00Z', orgId: 'org1', toolVersion: '0', apiVersion: '62.0' },
  products: [],
  personas: [],
  channels: [],
  capabilities: {
    apexClasses: 0, apexTriggers: 0, flows: 0, lwc: 0, aura: 0, platformEvents: [], changeDataCapture: [],
    namedCredentials: 0, externalDataSources: 0, remoteSites: 0, eventRelayConfigured: false,
  },
  identity: { ssoConfigs: [], loginsByType: [] },
  edges: [],
  inbound: { apps: [], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
  context: { products: {}, destinations: {}, callers: {} },
  coverage: {
    apexBodiesScanned: 0, apexBodiesUnreadable: 0, omniElementsScanned: 0, omniProceduresWithIntegrationElements: 0,
    omniElementsSkippedSuperseded: 0, prefixesUnresolved: [], notes: [], unavailable: [],
  },
  ...over,
});

describe('buildIntegrationMap', () => {
  it('every edge is drawn or listed', async () => {
    const a = await artifacts();
    const m = buildIntegrationMap(a);
    const drawn = m.rows.reduce((n, r) => n + r.outbound.reduce((k, c) => k + c.edges, 0), 0);
    expect(drawn + m.unresolved.length).toBe(a.edges.length);
  });

  it('outbound: a traced call is in use, endpointOnly is configured only', () => {
    const m = buildIntegrationMap(base({
      edges: [ncEdge(null, 'Live_NC', 'apexCallout'), ncEdge(null, 'Idle_NC', 'endpointOnly')],
    }));
    const org = m.rows.find((r) => r.kind === 'org')!;
    expect(org.outbound.map((c) => [c.endpoint, c.status])).toEqual([['Live_NC', 'inUse'], ['Idle_NC', 'configuredOnly']]);
  });

  it('product-attributed inbound sits on the product row; the rest on the org row', () => {
    const m = buildIntegrationMap(base({
      products: [product('ACME')],
      inbound: { apps: [inApp({ name: 'ACME Cloudhub', product: 'ACME' }), inApp({ name: 'Example Monitor' })], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
    }));
    expect(m.rows.map((r) => [r.key, r.inbound.map((c) => c.name)])).toEqual([
      ['ACME', ['ACME Cloudhub']],
      ['org', ['Example Monitor']],
    ]);
  });

  it('twoWay only when a product row has both inbound and outbound', () => {
    const m = buildIntegrationMap(base({
      products: [product('ACME'), product('ZED'), product('BETA')],
      edges: [ncEdge('ACME', 'ACME_NC'), ncEdge('BETA', 'BETA_NC')],
      inbound: { apps: [inApp({ name: 'ACME App', product: 'ACME' }), inApp({ name: 'ZED App', product: 'ZED' })], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
    }));
    expect(m.rows.filter((r) => r.kind === 'product').map((r) => [r.key, r.twoWay])).toEqual([
      ['ACME', true], ['ZED', false], ['BETA', false],
    ]);
  });

  it('idle products are counted, not drawn', () => {
    const m = buildIntegrationMap(base({ products: [product('ACME'), product('IDLE')], edges: [ncEdge('ACME', 'ACME_NC')] }));
    expect(m.rows.map((r) => r.key)).toEqual(['ACME', 'org']);
    expect(m.idleProducts).toBe(1);
  });

  it('orders in-use cells first, then by logins or endpoint name', () => {
    const m = buildIntegrationMap(base({
      inbound: {
        apps: [
          inApp({ name: 'Dormant', status: 'configuredOnly', logins90d: 0 }),
          inApp({ name: 'Small', logins90d: 2 }),
          inApp({ name: 'Big', logins90d: 900 }),
          inApp({ name: 'Unknown', status: 'unverified' }),
        ],
        externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'partial',
      },
      edges: [ncEdge(null, 'Zed_NC', 'endpointOnly'), ncEdge(null, 'Beta_NC', 'apexCallout'), ncEdge(null, 'Alpha_NC', 'apexCallout')],
    }));
    const org = m.rows.find((r) => r.kind === 'org')!;
    expect(org.inbound.map((c) => c.name)).toEqual(['Big', 'Small', 'Dormant', 'Unknown']);
    expect(org.outbound.map((c) => c.endpoint)).toEqual(['Alpha_NC', 'Beta_NC', 'Zed_NC']);
  });

  it('collapses duplicate destinations on a row, keeping the strongest evidence', () => {
    const m = buildIntegrationMap(base({ edges: [ncEdge(null, 'Same_NC', 'endpointOnly'), ncEdge(null, 'Same_NC', 'apexCallout')] }));
    const org = m.rows.find((r) => r.kind === 'org')!;
    expect(org.outbound).toEqual([expect.objectContaining({ endpoint: 'Same_NC', status: 'inUse', edges: 2 })]);
  });

  it('lists calls with no named destination instead of dropping them', () => {
    const noDest: IntegrationEdge = {
      endpoint: 'https://internal.example.invalid', from: 'ACME', via: [{ type: 'ApexClass', name: 'AcmeSync' }],
      detection: 'apexCallout', attribution: 'prefixMatch',
    };
    const m = buildIntegrationMap(base({ products: [product('ACME')], edges: [noDest] }));
    expect(m.unresolved).toEqual([{ caller: 'ACME', via: [{ type: 'ApexClass', name: 'AcmeSync' }], detection: 'apexCallout' }]);
    expect(JSON.stringify(m.rows)).not.toContain('internal.example.invalid');
  });

  it('has no cap', () => {
    const apps = Array.from({ length: 45 }, (_, i) => inApp({ name: `App ${String(i).padStart(2, '0')}`, logins90d: i }));
    const edges = Array.from({ length: 120 }, (_, i) => ncEdge(null, `NC_${String(i).padStart(3, '0')}`, 'apexCallout'));
    const m = buildIntegrationMap(base({ edges, inbound: { apps, externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' } }));
    const org = m.rows.find((r) => r.kind === 'org')!;
    expect(org.inbound).toHaveLength(45);
    expect(org.outbound).toHaveLength(120);
    expect(m.inboundScaleMax).toBe(44);
  });

  it('an org with nothing either way is empty, with only the org row', () => {
    const m = buildIntegrationMap(base({}));
    expect(m.empty).toBe(true);
    expect(m.rows).toEqual([{
      key: 'org', kind: 'org', inbound: [], outbound: [], twoWay: false,
      plain: null, candidates: [], inUseIn: 0, inUseOut: 0, salesforceApps: [], unresolved: [],
    }]);
  });

  it('says inbound was not read when both inbound reads failed', () => {
    const m = buildIntegrationMap(base({
      coverage: {
        apexBodiesScanned: 0, apexBodiesUnreadable: 0, omniElementsScanned: 0, omniProceduresWithIntegrationElements: 0,
        omniElementsSkippedSuperseded: 0, prefixesUnresolved: [], notes: [],
        unavailable: [
          { scope: 'inbound.connectedApps', reason: 'failed', detail: 'x' },
          { scope: 'inbound.oauthTokens', reason: 'failed', detail: 'x' },
        ],
      },
    }));
    expect(m.inboundRead).toBe(false);
  });

  it('takes the destination from an API-name endpoint when no hop names it', () => {
    // How namedCredential and apexCallout edges arrive: the credential's API name in `endpoint`,
    // and no NamedCredential hop in `via`.
    const traced: IntegrationEdge = {
      endpoint: 'ACME_Service', from: 'ACME', via: [{ type: 'OmniProcess', name: 'Acme_Proc' }],
      detection: 'namedCredential', attribution: 'prefixMatch',
    };
    const callout: IntegrationEdge = {
      endpoint: 'https://api.example.invalid/v1', from: 'ACME', via: [{ type: 'ApexClass', name: 'AcmeSync' }],
      detection: 'apexCallout', attribution: 'prefixMatch',
    };
    const m = buildIntegrationMap(base({ products: [product('ACME')], edges: [traced, callout] }));
    expect(m.rows[0].outbound).toEqual([expect.objectContaining({ endpoint: 'ACME_Service', status: 'inUse' })]);
    expect(m.unresolved).toHaveLength(1);
    expect(JSON.stringify(m.rows)).not.toContain('api.example.invalid');
  });

  it('records which inbound reads were refused', () => {
    const fail = (scope: string) => ({ scope, reason: 'failed' as const, detail: 'x' });
    const cov = (scopes: string[]) => ({
      apexBodiesScanned: 0, apexBodiesUnreadable: 0, omniElementsScanned: 0, omniProceduresWithIntegrationElements: 0,
      omniElementsSkippedSuperseded: 0, prefixesUnresolved: [], notes: [], unavailable: scopes.map(fail),
    });
    const m = buildIntegrationMap(base({ coverage: cov(['inbound.oauthTokens', 'identity.loginsByType', 'inbound.connectedApps']) }));
    expect([m.tokensRead, m.loginsRead, m.connectedAppsRead]).toEqual([false, false, false]);
    expect(buildIntegrationMap(base({})).tokensRead).toBe(true);
  });

  it('never calls an org empty when its inbound side was not read', () => {
    const fail = (scope: string) => ({ scope, reason: 'failed' as const, detail: 'x' });
    const m = buildIntegrationMap(base({
      coverage: {
        apexBodiesScanned: 0, apexBodiesUnreadable: 0, omniElementsScanned: 0, omniProceduresWithIntegrationElements: 0,
        omniElementsSkippedSuperseded: 0, prefixesUnresolved: [], notes: [],
        unavailable: [fail('inbound.connectedApps'), fail('inbound.oauthTokens')],
      },
    }));
    expect(m.empty).toBe(false);
  });
});

const chainEdge = (
  from: string | null,
  nc: string,
  procedure: string,
  data: IntegrationEdge['data'],
): IntegrationEdge => ({
  endpoint: nc, from, via: [{ type: 'OmniProcess', name: procedure }, { type: 'ApexClass', name: `${procedure}Class` }],
  detection: 'remoteActionChain', attribution: from ? 'prefixMatch' : 'unattributed',
  data, startedBy: { type: 'OmniProcess', name: procedure },
});
const obj = (name: string, reads: boolean, writes: boolean) => ({ name, label: name, reads, writes });

describe('buildIntegrationMap: context and counts', () => {
  it('is two-way only when calls are in use in both directions', () => {
    const half = buildIntegrationMap(base({
      products: [product('ACME')],
      inbound: { apps: [inApp({ name: 'ACME Portal', product: 'ACME' })], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
      edges: [ncEdge('ACME', 'ACME_Idle', 'endpointOnly')],
    }));
    expect(half.rows.find((r) => r.key === 'ACME')!.twoWay).toBe(false);
    const both = buildIntegrationMap(base({
      products: [product('ACME')],
      inbound: { apps: [inApp({ name: 'ACME Portal', product: 'ACME' })], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
      edges: [ncEdge('ACME', 'ACME_Live', 'apexCallout')],
    }));
    expect(both.rows.find((r) => r.key === 'ACME')!.twoWay).toBe(true);
  });

  it('counts only callers and destinations in use', () => {
    const apps = [
      inApp({ name: 'ACME Live', product: 'ACME', status: 'inUse' }),
      ...Array.from({ length: 26 }, (_, i) => inApp({ name: `ACME Idle ${i}`, product: 'ACME', status: 'configuredOnly', tokens: 0 })),
    ];
    const m = buildIntegrationMap(base({
      products: [product('ACME')],
      inbound: { apps, externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
      edges: [ncEdge('ACME', 'A1', 'apexCallout'), ncEdge('ACME', 'A2', 'apexCallout'), ncEdge('ACME', 'A3', 'endpointOnly')],
    }));
    const row = m.rows.find((r) => r.key === 'ACME')!;
    expect([row.inUseIn, row.inUseOut]).toEqual([1, 2]);
  });

  it('unions data and starters across every edge a destination stands for', () => {
    const m = buildIntegrationMap(base({
      products: [product('ACME')],
      edges: [
        chainEdge('ACME', 'ACME_OG', 'AcmeSubmit', { objects: [obj('Acme_Order__c', false, true)], fromClasses: ['AcmeSubmitClass'], approximate: true }),
        chainEdge('ACME', 'ACME_OG', 'AcmeLookup', { objects: [obj('Account', true, false), obj('Acme_Order__c', true, false)], fromClasses: ['AcmeLookupClass'], approximate: true }),
      ],
    }));
    const cell = m.rows.find((r) => r.key === 'ACME')!.outbound[0];
    expect(cell.data).toEqual({
      objects: [obj('Account', true, false), obj('Acme_Order__c', true, true)],
      fromClasses: ['AcmeLookupClass', 'AcmeSubmitClass'],
      approximate: true,
    });
    expect(cell.startedBy).toEqual(['AcmeLookup', 'AcmeSubmit']);
  });

  it('has no data when no edge behind the cell had any', () => {
    const m = buildIntegrationMap(base({ edges: [chainEdge(null, 'ACME_OG', 'P', null)] }));
    expect(m.rows.find((r) => r.kind === 'org')!.outbound[0].data).toBeNull();
  });

  it('takes a remote site destination\'s context from the remote site, not a same-named credential', () => {
    const rp: IntegrationEdge = { endpoint: 'ACME_Shared', from: null, via: [{ type: 'RemoteProxy', name: 'ACME_Shared' }], detection: 'endpointOnly', attribution: 'unattributed' };
    const m = buildIntegrationMap(base({
      edges: [rp],
      context: { products: {}, callers: {}, destinations: {
        'NamedCredential:ACME_Shared': { type: 'NamedCredential', name: 'ACME_Shared', plain: { text: 'The credential', source: 'orgDescription' }, systemKind: null, domain: null },
        'RemoteProxy:ACME_Shared': { type: 'RemoteProxy', name: 'ACME_Shared', plain: { text: 'The remote site', source: 'orgDescription' }, systemKind: null, domain: null },
      } },
    }));
    const cell = m.rows.find((r) => r.kind === 'org')!.outbound[0];
    expect(cell.destinationType).toBe('RemoteProxy');
    expect(cell.context?.plain?.text).toBe('The remote site');
  });

  it('carries the product\'s plain line and candidates', () => {
    const m = buildIntegrationMap(base({
      products: [product('ACME')],
      edges: [ncEdge('ACME', 'A1', 'apexCallout')],
      context: { destinations: {}, callers: {}, products: { ACME: { plain: { text: 'Order capture', source: 'orgDescription' }, candidates: [] } } },
    }));
    const row = m.rows.find((r) => r.key === 'ACME')!;
    expect(row.plain).toEqual({ text: 'Order capture', source: 'orgDescription' });
    expect(row.candidates).toEqual([]);
  });

  it('groups Salesforce\'s own apps on the org row', () => {
    const m = buildIntegrationMap(base({
      inbound: { apps: [inApp({ name: 'Salesforce CLI' }), inApp({ name: 'Example Monitor' })], externalClientApps: 0, otherApiLogins: 0, tokenVisibility: 'all' },
      context: { products: {}, destinations: {}, callers: {
        'Salesforce CLI': { salesforceKind: { text: 'Salesforce developer tool', source: 'catalogue' } },
        'Example Monitor': { salesforceKind: null },
      } },
    }));
    const org = m.rows.find((r) => r.kind === 'org')!;
    expect(org.inbound.map((c) => c.name)).toEqual(['Example Monitor']);
    expect(org.salesforceApps.map((c) => c.name)).toEqual(['Salesforce CLI']);
    expect(org.salesforceApps[0].salesforceKind?.text).toBe('Salesforce developer tool');
  });

  it('lists each unresolved call under its product, else under the org', () => {
    const m = buildIntegrationMap(base({
      products: [product('ACME')],
      edges: [
        ncEdge('ACME', 'A1', 'apexCallout'),
        { endpoint: null, from: 'ACME', via: [{ type: 'OmniProcess', name: 'AcmeP' }], detection: 'remoteActionChain', attribution: 'prefixMatch' },
        { endpoint: null, from: null, via: [{ type: 'ApexClass', name: 'Loose' }], detection: 'remoteActionChain', attribution: 'unattributed' },
      ],
    }));
    expect(m.rows.find((r) => r.key === 'ACME')!.unresolved).toHaveLength(1);
    expect(m.rows.find((r) => r.kind === 'org')!.unresolved).toHaveLength(1);
    expect(m.unresolved).toHaveLength(2);
  });

  it('knows whether the data behind lines could be read', () => {
    const failed = (scope: string) => ({ scope, reason: 'failed' as const, detail: 'x' });
    const cov = (unavailable: AnatomyArtifact['coverage']['unavailable']) => ({ ...base({}).coverage, unavailable });
    expect(buildIntegrationMap(base({})).dataRead).toBe(true);
    expect(buildIntegrationMap(base({ coverage: cov([failed('context.objectLabels')]) })).dataRead).toBe(false);
    expect(buildIntegrationMap(base({ coverage: cov([failed('edges.apexBodies')]) })).dataRead).toBe(false);
  });
});
