// src/anatomy/inbound.ts
// Joins the inbound reads with the 90-day logins identity already collected, attributes each
// app to a product, and says what the evidence shows. Pure: no org, no clock but `asOf`.
import type { RawInbound } from './collectors/inbound.js';
import type { Identity, Inbound, InboundApp, InboundStatus, PrefixRegistry } from './types.js';
import { productForAppName } from './attribute.js';

/** The same window `collectIdentity` reads logins over, so tokens and logins are judged alike. */
const WINDOW_DAYS = 90;

/** UI, SAML and community logins are people signing in; this login type is a system calling in. */
const OAUTH_LOGIN = 'Remote Access 2.0';
const OTHER_API_LOGIN = 'Other Apex API';

export function classifyInbound(
  raw: RawInbound,
  logins: Identity['loginsByType'],
  registry: PrefixRegistry,
  asOf: string,
  /** False when the LoginHistory read was refused: logins are the only evidence for callers that hold no token. */
  loginsRead = true,
): Inbound {
  const cutoff = new Date(Date.parse(asOf) - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);

  // Summed rather than taken, deliberately. On the production reference org LoginHistory
  // returned several aggregate rows for one (Application, LoginType) tuple, and still did with
  // LoginSubType and Platform added to the grouping: the platform splits the aggregate and the
  // split is not observable from SOQL. Every row is a real share of the total.
  const loginsByApp = new Map<string, number>();
  let otherApiLogins = 0;
  for (const l of logins) {
    if (l.loginType === OTHER_API_LOGIN) otherApiLogins += l.count;
    if (l.loginType !== OAUTH_LOGIN || l.application === 'Browser') continue;
    loginsByApp.set(l.application, (loginsByApp.get(l.application) ?? 0) + l.count);
  }

  const tokensByApp = new Map<string, { tokens: number; uses: number; lastUsed: string | null }>();
  for (const t of raw.tokens ?? []) {
    const agg = tokensByApp.get(t.appName) ?? { tokens: 0, uses: 0, lastUsed: null };
    agg.tokens += 1;
    agg.uses += t.useCount;
    if (t.lastUsed !== null && (agg.lastUsed === null || t.lastUsed > agg.lastUsed)) agg.lastUsed = t.lastUsed;
    tokensByApp.set(t.appName, agg);
  }

  // Exact names only. On the production reference org three app names differed only by case and
  // wording, and nothing in the platform says whether they are one app or three.
  const configured = new Set(raw.connectedApps ?? []);
  const names = new Set<string>([...configured, ...tokensByApp.keys(), ...loginsByApp.keys()]);
  const tokensRead = raw.tokens !== null;
  // "Configured only" is a claim that nothing shows use. It needs every token visible AND the
  // logins read: a JWT bearer or client-credentials caller logs in without holding a token.
  const allVisible = tokensRead && raw.tokenVisibility === 'all' && loginsRead;

  const apps: InboundApp[] = [...names].map((name) => {
    const t = tokensByApp.get(name);
    const logins90d = loginsByApp.get(name) ?? 0;
    const lastUsed = t?.lastUsed ?? null;
    const inUse = logins90d > 0 || (lastUsed !== null && lastUsed >= cutoff);
    const status: InboundStatus = inUse ? 'inUse' : allVisible ? 'configuredOnly' : 'unverified';
    return {
      name,
      configured: configured.has(name),
      tokens: tokensRead ? (t?.tokens ?? 0) : null,
      lifetimeUses: tokensRead ? (t?.uses ?? 0) : null,
      lastUsed,
      logins90d,
      product: productForAppName(name, registry),
      status,
    };
  });

  apps.sort(
    (a, b) =>
      b.logins90d - a.logins90d ||
      (b.lifetimeUses ?? 0) - (a.lifetimeUses ?? 0) ||
      a.name.localeCompare(b.name),
  );

  return {
    apps,
    externalClientApps: raw.externalClientApps,
    otherApiLogins,
    tokenVisibility: raw.tokenVisibility,
  };
}
