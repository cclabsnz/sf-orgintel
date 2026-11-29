// test/unit/anatomy/inbound.test.ts
import { classifyInbound } from '../../../src/anatomy/inbound.js';
import type { RawInbound } from '../../../src/anatomy/collectors/inbound.js';
import type { Identity, PrefixRegistry } from '../../../src/anatomy/types.js';

const AS_OF = '2026-11-29T00:00:00.000Z';
const registry: PrefixRegistry = { byPrefix: new Map([['ACME', 'ACME']]), products: [], unresolved: [] };

const raw = (over: Partial<RawInbound> = {}): RawInbound => ({
  connectedApps: [],
  externalClientApps: 0,
  tokens: [],
  tokenVisibility: 'all',
  ...over,
});

const oauth = (application: string, count: number): Identity['loginsByType'][number] => ({
  application,
  loginType: 'Remote Access 2.0',
  count,
});

const app = (inbound: ReturnType<typeof classifyInbound>, name: string) => {
  const found = inbound.apps.find((a) => a.name === name);
  if (!found) throw new Error(`no app ${name}`);
  return found;
};

describe('classifyInbound', () => {
  it('sums duplicate login rows per application', () => {
    // The platform returns split partial aggregates for one key tuple; see the plan's Task 1.
    const out = classifyInbound(raw(), [oauth('ACME Cloudhub', 10), oauth('ACME Cloudhub', 5)], registry, AS_OF);
    expect(app(out, 'ACME Cloudhub').logins90d).toBe(15);
  });

  it('ignores Browser and non-OAuth logins, and counts Other Apex API apart', () => {
    const out = classifyInbound(
      raw(),
      [
        oauth('Browser', 139),
        { application: 'Portal', loginType: 'SAML Sfdc Initiated SSO', count: 80 },
        { application: 'N/A', loginType: 'Other Apex API', count: 35 },
      ],
      registry,
      AS_OF,
    );
    expect(out.apps).toEqual([]);
    expect(out.otherApiLogins).toBe(35);
  });

  it('a login alone makes an app in use, with no token', () => {
    const out = classifyInbound(raw({ connectedApps: ['ACME Cloudhub'] }), [oauth('ACME Cloudhub', 14000)], registry, AS_OF);
    expect(app(out, 'ACME Cloudhub')).toMatchObject({ status: 'inUse', tokens: 0, logins90d: 14000 });
  });

  it('a recent token alone makes an app in use', () => {
    const out = classifyInbound(
      raw({ tokens: [{ appName: 'Example Monitor', useCount: 9, lastUsed: '2026-11-01' }] }),
      [],
      registry,
      AS_OF,
    );
    expect(app(out, 'Example Monitor').status).toBe('inUse');
  });

  it('an old token is configured only', () => {
    const out = classifyInbound(
      raw({ connectedApps: ['Old Siem'], tokens: [{ appName: 'Old Siem', useCount: 0, lastUsed: '2022-07-19' }] }),
      [],
      registry,
      AS_OF,
    );
    expect(app(out, 'Old Siem')).toMatchObject({ status: 'configuredOnly', tokens: 1, lifetimeUses: 0, lastUsed: '2022-07-19' });
  });

  it('a configured app with no evidence is configured only', () => {
    const out = classifyInbound(raw({ connectedApps: ['Quiet App'] }), [], registry, AS_OF);
    expect(app(out, 'Quiet App')).toMatchObject({ status: 'configuredOnly', tokens: 0, configured: true });
  });

  it('partial visibility never says configured only', () => {
    const out = classifyInbound(
      raw({ connectedApps: ['Quiet App', 'ACME Cloudhub'], tokenVisibility: 'partial' }),
      [oauth('ACME Cloudhub', 3)],
      registry,
      AS_OF,
    );
    expect(app(out, 'Quiet App').status).toBe('unverified');
    expect(app(out, 'ACME Cloudhub').status).toBe('inUse');
    expect(out.tokenVisibility).toBe('partial');
  });

  it('a refused token read leaves token figures null and claims no dormancy', () => {
    const out = classifyInbound(raw({ connectedApps: ['Quiet App', 'ACME Cloudhub'], tokens: null }), [oauth('ACME Cloudhub', 3)], registry, AS_OF);
    expect(app(out, 'Quiet App')).toMatchObject({ tokens: null, lifetimeUses: null, status: 'unverified' });
    expect(app(out, 'ACME Cloudhub').status).toBe('inUse');
  });

  it('an observed app with no configured match is kept', () => {
    const out = classifyInbound(raw({ tokens: [{ appName: 'Zed Sync', useCount: 3, lastUsed: '2026-11-20' }] }), [], registry, AS_OF);
    expect(app(out, 'Zed Sync').configured).toBe(false);
  });

  it('names are joined exactly', () => {
    const out = classifyInbound(
      raw({ connectedApps: ['Example Monitor'], tokens: [{ appName: 'example monitor', useCount: 1, lastUsed: '2026-11-20' }] }),
      [],
      registry,
      AS_OF,
    );
    expect(out.apps.map((a) => a.name).sort()).toEqual(['Example Monitor', 'example monitor']);
  });

  it('attributes products by first word', () => {
    const out = classifyInbound(raw({ connectedApps: ['ACME Cloudhub', 'Acmeware Monitor'] }), [], registry, AS_OF);
    expect(app(out, 'ACME Cloudhub').product).toBe('ACME');
    expect(app(out, 'Acmeware Monitor').product).toBeNull();
  });

  it('sorts by logins, then lifetime uses, then name', () => {
    const out = classifyInbound(
      raw({
        connectedApps: ['B', 'A', 'C'],
        tokens: [
          { appName: 'A', useCount: 5, lastUsed: '2026-11-20' },
          { appName: 'B', useCount: 50, lastUsed: '2026-11-20' },
        ],
      }),
      [oauth('C', 7)],
      registry,
      AS_OF,
    );
    expect(out.apps.map((a) => a.name)).toEqual(['C', 'B', 'A']);
  });

  it('a refused login read makes no dormancy claim, even with every token visible', () => {
    // A JWT or client-credentials caller holds no token; with logins unread, "no token" proves nothing.
    const out = classifyInbound(
      raw({ connectedApps: ['Quiet App', 'Example Monitor'], tokens: [{ appName: 'Example Monitor', useCount: 3, lastUsed: '2026-11-20' }] }),
      [],
      registry,
      AS_OF,
      false,
    );
    expect(app(out, 'Quiet App').status).toBe('unverified');
    expect(app(out, 'Example Monitor').status).toBe('inUse');
  });
});
