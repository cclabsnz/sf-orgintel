// src/anatomy/context/text.ts
// Mechanical clean-up for text the org holds. Nothing here rewords anything: whitespace is
// collapsed, URLs are cut to the domain that owns them, and that is all. A description is free
// text, so it can carry a path or a query string that names a system's internals; the map shows
// which organisation's domain a link points at, never the link.

/** Two-level public suffixes under which the registrable domain takes three labels. Fixed list. */
const TWO_LEVEL = new Set([
  'co.nz', 'govt.nz', 'org.nz', 'net.nz', 'ac.nz', 'health.nz',
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk',
  'com.au', 'gov.au', 'org.au', 'net.au', 'edu.au',
]);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** The domain a host belongs to, e.g. `api.orders.example.org` → `example.org`. Null for an address or a bare name. */
export function registrableDomain(host: string): string | null {
  const h = host.trim().toLowerCase().replace(/\.$/, '');
  if (h.length === 0 || IPV4.test(h) || h.includes(':')) return null;
  const labels = h.split('.');
  if (labels.length < 2 || labels.some((l) => l.length === 0)) return null;
  const lastTwo = labels.slice(-2).join('.');
  if (TWO_LEVEL.has(lastTwo)) return labels.length >= 3 ? labels.slice(-3).join('.') : null;
  return lastTwo;
}

/** A URL with any scheme. `]` stays inside it, so a bracketed host or path is taken whole. */
const SCHEME_URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"')]+/gi;
/** A host written without a scheme: starting `www.`, or followed by a path, query or fragment. */
const WWW_HOST = /\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s<>"')]*)?/gi;
const HOST_WITH_PATH = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}[/?#][^\s<>"')]*/gi;
/** A bare host with a subdomain. A plain `example.org` already is its registrable domain. */
const BARE_SUBDOMAIN = /\b(?:[a-z0-9-]+\.){2,}[a-z]{2,}\b/gi;

const hostOnly = (m: string): string => registrableDomain(m.split(/[/?#]/)[0]) ?? '';

/**
 * Every URL or host in `text` replaced by its registrable domain, or removed when it has none.
 * Descriptions are free text, so a link can be written with any scheme or none at all.
 */
export function replaceUrls(text: string): string {
  return text
    .replace(SCHEME_URL, (m) => {
      try {
        return registrableDomain(new URL(m).hostname) ?? '';
      } catch {
        return '';
      }
    })
    .replace(WWW_HOST, hostOnly)
    .replace(HOST_WITH_PATH, hostOnly)
    .replace(BARE_SUBDOMAIN, hostOnly)
    .replace(/ {2,}/g, ' ');
}

/** A description as the org holds it, cleaned for display. Null when there is nothing to show. */
export function cleanDescription(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const s = replaceUrls(raw).replace(/\s+/g, ' ').trim();
  return s.length > 0 ? s : null;
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whether a label only restates an API name: same letters and digits, ignoring case and separators. */
export function sameName(a: string, b: string): boolean {
  return norm(a) === norm(b);
}
