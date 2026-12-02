// src/anatomy/context/buildContext.ts
// Pure. Turns what the org says about its apps, credentials and remote sites into the
// plain-language lines the map shows, each tagged with where it came from. Nothing is reworded:
// a value is a description as written, a label as written, or a catalogue entry. When the
// evidence does not settle which text belongs to a box, the box gets none.
import type { AppDetail } from '../collectors/products.js';
import type { NamedCredentialDetail, RemoteProxyDetail } from '../collectors/integrationEdges.js';
import { matchesAtBoundary } from '../prefixRegistry.js';
import type { CallerContext, ContextText, DestinationContext, IntegrationContext, Product, ProductContext } from '../types.js';
import { SALESFORCE_APPS, systemKindFor } from './catalogues.js';
import { cleanDescription, registrableDomain, sameName } from './text.js';

export interface ContextInputs {
  products: readonly Product[];
  /** Null when CustomApplication was not read. */
  appDetails: readonly AppDetail[] | null;
  /** Null when NamedCredential was not read. */
  namedCredentials: readonly NamedCredentialDetail[] | null;
  /** Null when RemoteProxy was not read. */
  remoteProxies: readonly RemoteProxyDetail[] | null;
  inboundApps: readonly { name: string }[];
}

/** A description first, else a label that says more than the API name, else nothing. */
function plainFor(apiName: string, label: string | null, description: string | null): ContextText | null {
  const d = cleanDescription(description);
  if (d) return { text: d, source: 'orgDescription' };
  const l = cleanDescription(label);
  if (l && !sameName(l, apiName)) return { text: l, source: 'orgLabel' };
  return null;
}

function productContext(p: Product, apps: readonly AppDetail[] | null): ProductContext {
  if (p.source !== 'app' || apps === null) return { plain: null, candidates: [] };
  const matching = apps.filter((a) => matchesAtBoundary(p.key, a.developerName));
  const exact = apps.find((a) => a.developerName.toUpperCase() === p.key || (a.label !== null && sameName(a.label, p.key)));
  const pick = exact ?? (matching.length === 1 ? matching[0] : undefined);
  if (pick) return { plain: plainFor(p.key, pick.label, pick.description), candidates: [] };
  return { plain: null, candidates: matching.map((a) => cleanDescription(a.label) ?? a.developerName).sort() };
}

/** The host of an endpoint, when it is a URL. A `callout:` reference or blank names no host. */
function hostOf(endpoint: string | null): string | null {
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) return null;
  try {
    return new URL(endpoint).hostname;
  } catch {
    return null;
  }
}

function destination(
  type: DestinationContext['type'],
  name: string,
  label: string | null,
  description: string | null,
  endpoint: string | null,
): DestinationContext {
  const host = hostOf(endpoint);
  const kind = host ? systemKindFor(host) : null;
  return {
    type,
    name,
    plain: plainFor(name, label, description),
    systemKind: kind ? { text: kind, source: 'catalogue' } : null,
    domain: host ? registrableDomain(host) : null,
  };
}

const byKey = <T>(entries: Array<[string, T]>): Record<string, T> =>
  Object.fromEntries([...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));

export function buildContext(i: ContextInputs): IntegrationContext {
  const products = byKey(i.products.map((p): [string, ProductContext] => [p.key, productContext(p, i.appDetails)]));

  const destinations = byKey<DestinationContext>([
    ...(i.namedCredentials ?? []).map((d): [string, DestinationContext] =>
      [`NamedCredential:${d.name}`, destination('NamedCredential', d.name, d.label, d.description, d.endpoint)]),
    ...(i.remoteProxies ?? []).map((d): [string, DestinationContext] =>
      [`RemoteProxy:${d.name}`, destination('RemoteProxy', d.name, null, d.description, d.endpointUrl)]),
  ]);

  const callers = byKey(i.inboundApps.map((a): [string, CallerContext] => {
    const kind = SALESFORCE_APPS.get(a.name);
    return [a.name, { salesforceKind: kind ? { text: kind, source: 'catalogue' } : null }];
  }));

  return { products, destinations, callers };
}
