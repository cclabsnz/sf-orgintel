// src/anatomy/collectors/inbound.ts
// Who calls into the org over OAuth: Connected Apps configured, External Client Apps, and the
// tokens issued to them. Reads only; classification is `../inbound.ts`, which needs no org.
//
// Every read is attempted independently and a refusal is recorded, never turned into a zero:
// "no tokens" and "tokens not read" are opposite claims about whether an app is still used.
import type { IntelContext } from '../../lib/wire.js';
import type { Unavailable } from '../types.js';

export const CONNECTED_APPS_SOQL = 'SELECT Name FROM ConnectedApplication ORDER BY Name';
export const EXTERNAL_CLIENT_APPS_SOQL = 'SELECT COUNT(Id) FROM ExternalClientApplication';
// No COUNT(Id): OauthToken rejects it ("field Id does not support aggregate operator COUNT").
export const OAUTH_TOKENS_SOQL = 'SELECT AppName, UseCount, LastUsedDate FROM OauthToken ORDER BY AppName';
export const USER_PERMISSIONS_SOQL = 'SELECT PermissionsManageUsers FROM UserPermissionAccess';

export interface RawToken {
  appName: string;
  useCount: number;
  /** YYYY-MM-DD. */
  lastUsed: string | null;
}

export interface RawInbound {
  /** Null when the read was refused. */
  connectedApps: string[] | null;
  externalClientApps: number | null;
  tokens: RawToken[] | null;
  tokenVisibility: 'all' | 'partial';
}

function refused(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function collectInbound(
  ctx: IntelContext,
  notes: string[],
  unavailable: Unavailable[],
): Promise<RawInbound> {
  const fail = (scope: string, what: string, e: unknown): void => {
    const detail = `${what} could not be read: ${refused(e)}`;
    notes.push(detail);
    unavailable.push({ scope, reason: 'failed', detail });
  };

  let connectedApps: string[] | null = null;
  try {
    const rows = await ctx.soql.queryAll<{ Name?: string }>(CONNECTED_APPS_SOQL);
    connectedApps = rows.map((r) => r.Name ?? '').filter((n) => n !== '').sort((a, b) => a.localeCompare(b));
  } catch (e) {
    fail('inbound.connectedApps', 'Connected Apps', e);
  }

  let externalClientApps: number | null = null;
  try {
    const rows = await ctx.tooling.query<{ expr0?: number }>(EXTERNAL_CLIENT_APPS_SOQL);
    externalClientApps = Number(rows[0]?.expr0 ?? 0);
  } catch (e) {
    fail('inbound.externalClientApps', 'External Client Apps', e);
  }

  let tokens: RawToken[] | null = null;
  try {
    const rows = await ctx.soql.queryAll<{ AppName?: string; UseCount?: number | null; LastUsedDate?: string | null }>(
      OAUTH_TOKENS_SOQL,
    );
    tokens = rows.map((r) => ({
      appName: r.AppName ?? 'unknown',
      useCount: Number(r.UseCount ?? 0),
      lastUsed: r.LastUsedDate ? r.LastUsedDate.slice(0, 10) : null,
    }));
  } catch (e) {
    fail('inbound.oauthTokens', 'OAuth tokens', e);
  }

  // OauthToken filters rather than refuses: a user without Manage Users gets their own tokens
  // back with no error, and every other app would then read as never used. On the production
  // reference org UserPermissionAccess answered directly, so it is the signal; if it cannot be
  // read, assume partial, since claiming dormancy we could not see is the worse error.
  let tokenVisibility: 'all' | 'partial' = 'partial';
  try {
    const res = await ctx.soql.query<{ PermissionsManageUsers?: boolean }>(USER_PERMISSIONS_SOQL);
    if (res.records[0]?.PermissionsManageUsers === true) tokenVisibility = 'all';
  } catch {
    // Falls through to partial; the note below says why.
  }
  if (tokenVisibility === 'partial') {
    notes.push(
      'This user could not be shown to hold Manage Users, so OAuth tokens may be filtered to their own: ' +
        'an app with no token visible is marked unverified rather than configured only.',
    );
  }

  return { connectedApps, externalClientApps, tokens, tokenVisibility };
}
