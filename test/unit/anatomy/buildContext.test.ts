// test/unit/anatomy/buildContext.test.ts
import { describe, it, expect } from '@jest/globals';
import { buildContext, type ContextInputs } from '../../../src/anatomy/context/buildContext.js';
import type { Product } from '../../../src/anatomy/types.js';

const product = (key: string, source: Product['source'] = 'app'): Product =>
  ({ key, label: key, source, componentCount: 10, prefixes: [key] });
const app = (developerName: string, label: string | null = null, description: string | null = null) =>
  ({ developerName, label, description });

const inputs = (over: Partial<ContextInputs>): ContextInputs => ({
  products: [],
  appDetails: [],
  namedCredentials: [],
  remoteProxies: [],
  inboundApps: [],
  ...over,
});

describe('buildContext: products', () => {
  it('prefers the app whose DeveloperName equals the key', () => {
    const c = buildContext(inputs({
      products: [product('ACME')],
      appDetails: [app('ACME', 'Acme', 'Order capture'), app('ACME_Reports', 'Acme Reports', 'Reporting')],
    }));
    expect(c.products.ACME).toEqual({ plain: { text: 'Order capture', source: 'orgDescription' }, candidates: [] });
  });

  it('prefers the app whose Label equals the key', () => {
    const c = buildContext(inputs({
      products: [product('ACME')],
      appDetails: [app('X1', 'ACME', 'Order capture'), app('ACME_Reports', 'Acme Reports', 'Reporting')],
    }));
    expect(c.products.ACME.plain).toEqual({ text: 'Order capture', source: 'orgDescription' });
  });

  it('uses the only matching app, falling back to its label', () => {
    const c = buildContext(inputs({
      products: [product('ZED')],
      appDetails: [app('ZED_Console', 'Zed field console')],
    }));
    expect(c.products.ZED).toEqual({ plain: { text: 'Zed field console', source: 'orgLabel' }, candidates: [] });
  });

  it('shows nothing and lists the candidates when several apps match and none exactly', () => {
    const c = buildContext(inputs({
      products: [product('BETA')],
      appDetails: [app('BETA_Two', 'Beta Two', 'Second'), app('BETA_One', 'Beta One', 'First'), app('BETA_Three')],
    }));
    expect(c.products.BETA).toEqual({ plain: null, candidates: ['BETA_Three', 'Beta One', 'Beta Two'] });
  });

  it('cleans candidate labels like every other org text', () => {
    const c = buildContext(inputs({
      products: [product('BETA')],
      appDetails: [app('BETA_One', 'Visit https://x.acme.org/y'), app('BETA_Two', 'Beta Two')],
    }));
    expect(c.products.BETA.candidates).toEqual(['Beta Two', 'Visit acme.org']);
  });

  it('does not repeat a label that only restates the key', () => {
    const c = buildContext(inputs({ products: [product('ACME')], appDetails: [app('ACME', 'Acme')] }));
    expect(c.products.ACME.plain).toBeNull();
  });

  it('gives no app text to a product found from a package', () => {
    const c = buildContext(inputs({ products: [product('ACME', 'package')], appDetails: [app('ACME', 'Acme', 'Order capture')] }));
    expect(c.products.ACME).toEqual({ plain: null, candidates: [] });
  });

  it('claims nothing when apps were not read', () => {
    const c = buildContext(inputs({ products: [product('ACME')], appDetails: null }));
    expect(c.products.ACME).toEqual({ plain: null, candidates: [] });
  });

  it('reduces a URL in a description to its domain', () => {
    const c = buildContext(inputs({
      products: [product('ACME')],
      appDetails: [app('ACME', null, 'Docs at https://svc.acme.co.nz/a/b?q=1 here')],
    }));
    expect(c.products.ACME.plain?.text).toBe('Docs at acme.co.nz here');
  });
});

describe('buildContext: destinations', () => {
  it('uses a readable label, the catalogued system and the domain', () => {
    const c = buildContext(inputs({
      namedCredentials: [{ name: 'ACME_OG', label: 'Acme order gateway', description: null, endpoint: 'https://acme-og.cloudhub.io/x' }],
    }));
    expect(c.destinations['NamedCredential:ACME_OG']).toEqual({
      type: 'NamedCredential',
      name: 'ACME_OG',
      plain: { text: 'Acme order gateway', source: 'orgLabel' },
      systemKind: { text: 'MuleSoft CloudHub', source: 'catalogue' },
      domain: 'cloudhub.io',
    });
  });

  it('prefers the description to the label and strips its URLs', () => {
    const c = buildContext(inputs({
      namedCredentials: [{ name: 'ACME_OG', label: 'Acme order gateway', description: 'Orders out, see https://svc.acme.co.nz/a', endpoint: null }],
    }));
    expect(c.destinations['NamedCredential:ACME_OG'].plain).toEqual({ text: 'Orders out, see acme.co.nz', source: 'orgDescription' });
  });

  it('keeps an unlisted host to its domain and names no system', () => {
    const c = buildContext(inputs({
      remoteProxies: [{ name: 'BETA_Feed', description: 'Beta partner feed', endpointUrl: 'https://feed.beta.example.org/v1' }],
    }));
    expect(c.destinations['RemoteProxy:BETA_Feed']).toEqual({
      type: 'RemoteProxy',
      name: 'BETA_Feed',
      plain: { text: 'Beta partner feed', source: 'orgDescription' },
      systemKind: null,
      domain: 'example.org',
    });
  });

  it('says nothing about a blank or non-URL endpoint', () => {
    const c = buildContext(inputs({
      namedCredentials: [
        { name: 'A', label: null, description: null, endpoint: null },
        { name: 'B', label: 'B', description: null, endpoint: 'callout:Other' },
      ],
    }));
    for (const k of ['NamedCredential:A', 'NamedCredential:B']) {
      expect(c.destinations[k]).toMatchObject({ plain: null, systemKind: null, domain: null });
    }
  });

  it('keeps a credential and a remote site of the same name apart', () => {
    const c = buildContext(inputs({
      namedCredentials: [{ name: 'ACME_Shared', label: null, description: 'The credential', endpoint: null }],
      remoteProxies: [{ name: 'ACME_Shared', description: 'The remote site', endpointUrl: null }],
    }));
    expect(c.destinations['NamedCredential:ACME_Shared'].plain?.text).toBe('The credential');
    expect(c.destinations['RemoteProxy:ACME_Shared'].plain?.text).toBe('The remote site');
  });

  it('claims nothing for destinations whose read failed', () => {
    const c = buildContext(inputs({ namedCredentials: null, remoteProxies: null }));
    expect(c.destinations).toEqual({});
  });
});

describe('buildContext: callers', () => {
  it('recognises the apps Salesforce itself provides, by exact name', () => {
    const c = buildContext(inputs({ inboundApps: [{ name: 'Salesforce CLI' }, { name: 'Acme Portal' }] }));
    expect(c.callers['Salesforce CLI']).toEqual({ salesforceKind: { text: 'Salesforce developer tool', source: 'catalogue' } });
    expect(c.callers['Acme Portal']).toEqual({ salesforceKind: null });
  });
});

describe('buildContext: determinism', () => {
  it('inserts every record in sorted key order', () => {
    const c = buildContext(inputs({
      products: [product('ZED'), product('ACME')],
      namedCredentials: [
        { name: 'Z', label: null, description: null, endpoint: null },
        { name: 'A', label: null, description: null, endpoint: null },
      ],
      inboundApps: [{ name: 'Zed' }, { name: 'Acme' }],
    }));
    expect(Object.keys(c.products)).toEqual(['ACME', 'ZED']);
    expect(Object.keys(c.destinations)).toEqual(['NamedCredential:A', 'NamedCredential:Z']);
    expect(Object.keys(c.callers)).toEqual(['Acme', 'Zed']);
  });
});
