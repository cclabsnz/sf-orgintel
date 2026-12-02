// test/unit/anatomy/contextText.test.ts
import { describe, it, expect } from '@jest/globals';
import { cleanDescription, registrableDomain, replaceUrls, sameName } from '../../../src/anatomy/context/text.js';
import { SALESFORCE_APPS, systemKindFor } from '../../../src/anatomy/context/catalogues.js';

describe('registrableDomain', () => {
  it('keeps the last two labels', () => {
    expect(registrableDomain('api.orders.example.org')).toBe('example.org');
  });
  it('keeps three labels under a known two-level suffix', () => {
    expect(registrableDomain('svc.acme.co.nz')).toBe('acme.co.nz');
    expect(registrableDomain('svc.acme.govt.nz')).toBe('acme.govt.nz');
  });
  it('refuses addresses and single-label hosts', () => {
    expect(registrableDomain('10.0.0.1')).toBeNull();
    expect(registrableDomain('localhost')).toBeNull();
  });
});

describe('replaceUrls', () => {
  it('reduces a URL to its registrable domain', () => {
    expect(replaceUrls('See https://svc.acme.co.nz/v2/orders?x=1 for details')).toBe('See acme.co.nz for details');
  });
  it('stops at closing punctuation', () => {
    expect(replaceUrls('(http://a.example.org/path).')).toBe('(example.org).');
  });
});

describe('replaceUrls: shapes found in review', () => {
  it('reduces a schemeless host with a path', () => {
    expect(replaceUrls('see api.internal.acme.org/v1/orders?id=1 now')).toBe('see acme.org now');
  });
  it('reduces a www host', () => {
    expect(replaceUrls('at www.acme.org/path/x')).toBe('at acme.org');
  });
  it('reduces any scheme, not only http', () => {
    expect(replaceUrls('drop ftp://files.acme.org/drop/secret here')).toBe('drop acme.org here');
  });
  it('keeps a bracket inside the URL with the URL', () => {
    expect(replaceUrls('x https://svc.acme.org/a]b/c y')).toBe('x acme.org y');
  });
  it('drops a bracketed address entirely', () => {
    expect(replaceUrls('x https://[::1]/x y')).toBe('x y');
  });
  it('reduces a bare host with a subdomain', () => {
    expect(replaceUrls('Calls api.internal.acme.org daily')).toBe('Calls acme.org daily');
  });
  it('leaves ordinary words with a dot alone', () => {
    expect(replaceUrls('Built on Node.js, e.g. for acme.org.')).toBe('Built on Node.js, e.g. for acme.org.');
  });
});

describe('cleanDescription', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanDescription('  Orders\n\n  gateway  ')).toBe('Orders gateway');
  });
  it('treats empty and blank as absent', () => {
    expect(cleanDescription('')).toBeNull();
    expect(cleanDescription(null)).toBeNull();
    expect(cleanDescription(undefined)).toBeNull();
    expect(cleanDescription('   ')).toBeNull();
  });
});

describe('sameName', () => {
  it('ignores case and separators', () => {
    expect(sameName('Acme Orders', 'Acme_Orders')).toBe(true);
  });
  it('tells different names apart', () => {
    expect(sameName('Order gateway', 'ACME_OG')).toBe(false);
  });
});

describe('systemKindFor', () => {
  it('matches a catalogued suffix', () => {
    expect(systemKindFor('acme-orders.cloudhub.io')).toBe('MuleSoft CloudHub');
    expect(systemKindFor('acme.sharepoint.com')).toBe('Microsoft SharePoint');
  });
  it('matches at a label boundary only', () => {
    expect(systemKindFor('notcloudhub.io')).toBeNull();
  });
  it('returns null for an unlisted host', () => {
    expect(systemKindFor('example.org')).toBeNull();
  });
});

describe('SALESFORCE_APPS', () => {
  it('maps exact names to a kind', () => {
    expect(SALESFORCE_APPS.get('Salesforce CLI')).toBe('Salesforce developer tool');
    expect(SALESFORCE_APPS.get('salesforce cli')).toBeUndefined();
  });
});
