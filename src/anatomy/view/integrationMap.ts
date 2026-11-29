// src/anatomy/view/integrationMap.ts
// View B's layout as data: which connection sits on which row, in what order, with what evidence.
// No markup and no geometry here, so every honesty rule below is testable without a picture.
//
// Rows are products that integrate in either direction, then the org. Inbound apps sit on their
// product's row when their name says whose they are, outbound destinations when a call was traced
// to the product; everything else is the org's. Nothing is capped: an org with forty callers gets
// forty rows of callers, and a reader is never left to guess what a limit cut.
import type { AnatomyArtifact, ChainHop, Detection, InboundStatus, IntegrationEdge } from '../types.js';

export type Evidence = InboundStatus;

export interface InboundCell {
  name: string;
  logins90d: number;
  /** Tokens held. Null when `OauthToken` was not read. */
  tokens: number | null;
  lifetimeUses: number | null;
  lastUsed: string | null;
  status: Evidence;
  configured: boolean;
}

export interface OutboundCell {
  /** The Named Credential or Remote Site Setting, by metadata name. Never a URL. */
  endpoint: string;
  /** In use when a call to it was traced; configured only when it was found with no caller. */
  status: Evidence;
  /** The chain of the strongest edge behind this cell. */
  via: ChainHop[];
  /** How many artifact edges this cell stands for, so every edge is accounted for. */
  edges: number;
}

export interface MapRow {
  key: string;
  kind: 'product' | 'org';
  inbound: InboundCell[];
  outbound: OutboundCell[];
  /** The product both calls out and is called into. Not a claim that the two are one system. */
  twoWay: boolean;
}

export interface UnresolvedCall {
  /** Product key, else the Apex class making the call, else null. */
  caller: string | null;
  via: ChainHop[];
  detection: Detection;
}

export interface IntegrationMap {
  rows: MapRow[];
  idleProducts: number;
  unresolved: UnresolvedCall[];
  inboundScaleMax: number;
  /** False when the Connected App and OAuth token reads were both refused. */
  inboundRead: boolean;
  tokensRead: boolean;
  loginsRead: boolean;
  connectedAppsRead: boolean;
  /** Nothing found either way, and every read that could have found something succeeded. */
  empty: boolean;
}

const ORG = 'org';
const RANK: Record<Evidence, number> = { inUse: 0, configuredOnly: 1, unverified: 2 };

/** A metadata API name: what a Named Credential or Remote Site is called, and never a host or URL. */
const API_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * A destination is named by metadata, never by URL. A NamedCredential or RemoteProxy hop names it
 * when there is one. Failing that, `namedCredential` and `apexCallout` edges carry the credential
 * they call as an API name in `endpoint`, with no hop for it: on a real sandbox every traced call
 * arrived that way, so reading hops alone drew no product destination as in use.
 */
function destinationOf(e: IntegrationEdge): string | null {
  const hop = e.via.find((h) => h.type === 'NamedCredential') ?? e.via.find((h) => h.type === 'RemoteProxy');
  if (hop) return hop.name;
  return e.endpoint !== null && API_NAME.test(e.endpoint) ? e.endpoint : null;
}

export function buildIntegrationMap(a: AnatomyArtifact): IntegrationMap {
  const inbound = new Map<string, InboundCell[]>();
  const outbound = new Map<string, Map<string, OutboundCell>>();
  const unresolved: UnresolvedCall[] = [];
  const productKeys = new Set(a.products.map((p) => p.key));
  const rowFor = (product: string | null): string => (product !== null && productKeys.has(product) ? product : ORG);

  for (const app of a.inbound.apps) {
    const key = rowFor(app.product);
    const cells = inbound.get(key) ?? [];
    cells.push({
      name: app.name,
      logins90d: app.logins90d,
      tokens: app.tokens,
      lifetimeUses: app.lifetimeUses,
      lastUsed: app.lastUsed,
      status: app.status,
      configured: app.configured,
    });
    inbound.set(key, cells);
  }

  for (const e of a.edges) {
    const endpoint = destinationOf(e);
    if (endpoint === null) {
      const classHop = e.via.find((h) => h.type === 'ApexClass');
      unresolved.push({ caller: e.from ?? classHop?.name ?? null, via: [...e.via], detection: e.detection });
      continue;
    }
    const key = rowFor(e.from);
    const status: Evidence = e.detection === 'endpointOnly' ? 'configuredOnly' : 'inUse';
    const cells = outbound.get(key) ?? new Map<string, OutboundCell>();
    const seen = cells.get(endpoint);
    if (!seen) cells.set(endpoint, { endpoint, status, via: [...e.via], edges: 1 });
    else {
      seen.edges += 1;
      if (RANK[status] < RANK[seen.status]) Object.assign(seen, { status, via: [...e.via] });
    }
    outbound.set(key, cells);
  }

  const sortIn = (cells: InboundCell[]): InboundCell[] =>
    [...cells].sort(
      (x, y) =>
        RANK[x.status] - RANK[y.status] ||
        y.logins90d - x.logins90d ||
        (y.lifetimeUses ?? 0) - (x.lifetimeUses ?? 0) ||
        x.name.localeCompare(y.name),
    );
  const sortOut = (cells: Iterable<OutboundCell>): OutboundCell[] =>
    [...cells].sort((x, y) => RANK[x.status] - RANK[y.status] || x.endpoint.localeCompare(y.endpoint));

  const row = (key: string, kind: MapRow['kind']): MapRow => {
    const i = sortIn(inbound.get(key) ?? []);
    const o = sortOut(outbound.get(key)?.values() ?? []);
    return { key, kind, inbound: i, outbound: o, twoWay: kind === 'product' && i.length > 0 && o.length > 0 };
  };

  const productRows = a.products.map((p) => row(p.key, 'product'));
  const active = productRows.filter((r) => r.inbound.length > 0 || r.outbound.length > 0);
  const rows = [...active, row(ORG, 'org')];

  const failed = new Set(a.coverage.unavailable.filter((u) => u.reason === 'failed').map((u) => u.scope));
  const connectedAppsRead = !failed.has('inbound.connectedApps');
  const tokensRead = !failed.has('inbound.oauthTokens');
  const loginsRead = !failed.has('identity.loginsByType');
  const inboundRead = connectedAppsRead || tokensRead;

  return {
    rows,
    idleProducts: productRows.length - active.length,
    unresolved,
    inboundScaleMax: a.inbound.apps.reduce((m, x) => Math.max(m, x.logins90d), 0),
    inboundRead,
    tokensRead,
    loginsRead,
    connectedAppsRead,
    // "No integration found" is a finding only when everything that could have found one was read.
    empty: a.inbound.apps.length === 0 && a.edges.length === 0 && connectedAppsRead && tokensRead && loginsRead,
  };
}
