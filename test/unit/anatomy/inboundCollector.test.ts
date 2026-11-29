// test/unit/anatomy/inboundCollector.test.ts
import { mockSoql, mockTooling, mockIntelContext } from '../helpers/mocks.js';
import {
  collectInbound,
  CONNECTED_APPS_SOQL,
  EXTERNAL_CLIENT_APPS_SOQL,
  OAUTH_TOKENS_SOQL,
  USER_PERMISSIONS_SOQL,
} from '../../../src/anatomy/collectors/inbound.js';
import type { Unavailable } from '../../../src/anatomy/types.js';

interface Overrides {
  apps?: Error;
  tokens?: Error;
  ecas?: Error;
  perms?: Error | { PermissionsManageUsers: boolean };
}

const ctx = (o: Overrides = {}) =>
  mockIntelContext({
    soql: mockSoql([
      { test: (s) => s === CONNECTED_APPS_SOQL, error: o.apps, records: [{ Name: 'Old Siem' }, { Name: 'ACME Cloudhub' }] },
      {
        test: (s) => s === OAUTH_TOKENS_SOQL,
        error: o.tokens,
        records: [
          { AppName: 'Old Siem', UseCount: 0, LastUsedDate: '2022-07-19T03:00:00.000+0000' },
          { AppName: 'Zed Sync', UseCount: 3, LastUsedDate: null },
        ],
      },
      {
        test: (s) => s === USER_PERMISSIONS_SOQL,
        error: o.perms instanceof Error ? o.perms : undefined,
        records: [o.perms instanceof Error ? {} : (o.perms ?? { PermissionsManageUsers: true })],
      },
    ]),
    tooling: mockTooling([{ test: (s) => s === EXTERNAL_CLIENT_APPS_SOQL, error: o.ecas, records: [{ expr0: 1 }] }]),
  });

describe('collectInbound', () => {
  it('pins the exact queries', () => {
    expect(CONNECTED_APPS_SOQL).toBe('SELECT Name FROM ConnectedApplication ORDER BY Name');
    expect(EXTERNAL_CLIENT_APPS_SOQL).toBe('SELECT COUNT(Id) FROM ExternalClientApplication');
    expect(OAUTH_TOKENS_SOQL).toBe('SELECT AppName, UseCount, LastUsedDate FROM OauthToken ORDER BY AppName');
    expect(USER_PERMISSIONS_SOQL).toBe('SELECT PermissionsManageUsers FROM UserPermissionAccess');
  });

  it('reads all three sources, with full visibility for a user who manages users', async () => {
    const notes: string[] = [];
    const unavailable: Unavailable[] = [];
    const out = await collectInbound(ctx(), notes, unavailable);
    expect(out.connectedApps).toEqual(['ACME Cloudhub', 'Old Siem']);
    expect(out.externalClientApps).toBe(1);
    expect(out.tokens).toEqual([
      { appName: 'Old Siem', useCount: 0, lastUsed: '2022-07-19' },
      { appName: 'Zed Sync', useCount: 3, lastUsed: null },
    ]);
    expect(out.tokenVisibility).toBe('all');
    expect(unavailable).toEqual([]);
  });

  it('a refused token read is null and recorded, never zero', async () => {
    const unavailable: Unavailable[] = [];
    const out = await collectInbound(ctx({ tokens: new Error('INSUFFICIENT_ACCESS') }), [], unavailable);
    expect(out.tokens).toBeNull();
    expect(unavailable).toEqual([expect.objectContaining({ scope: 'inbound.oauthTokens', reason: 'failed' })]);
  });

  it('a refused Connected App read is null and recorded', async () => {
    const unavailable: Unavailable[] = [];
    const out = await collectInbound(ctx({ apps: new Error('nope') }), [], unavailable);
    expect(out.connectedApps).toBeNull();
    expect(unavailable[0]).toMatchObject({ scope: 'inbound.connectedApps', reason: 'failed' });
  });

  it('a refused External Client App read is null and recorded', async () => {
    const unavailable: Unavailable[] = [];
    const out = await collectInbound(ctx({ ecas: new Error('nope') }), [], unavailable);
    expect(out.externalClientApps).toBeNull();
    expect(unavailable[0]).toMatchObject({ scope: 'inbound.externalClientApps', reason: 'failed' });
  });

  it('a user who cannot manage users sees only part of the tokens, and is told so', async () => {
    const notes: string[] = [];
    const out = await collectInbound(ctx({ perms: { PermissionsManageUsers: false } }), notes, []);
    expect(out.tokenVisibility).toBe('partial');
    expect(notes.join(' ')).toMatch(/Manage Users/);
  });

  it('an unreadable permission check fails safe to partial', async () => {
    const out = await collectInbound(ctx({ perms: new Error('nope') }), [], []);
    expect(out.tokenVisibility).toBe('partial');
  });
});
