// src/anatomy/context/edgeData.ts
// Pure. What data an outbound call carries, read from the code behind it. Measured on a real
// sandbox: the class that makes a callout is usually a thin connector that touches no object;
// the objects sit in the helper it calls. So each chain's classes are read together with the
// classes they call directly, one hop and no further. That is a regex over source, not a call
// graph, so every result is marked approximate.
import { regexAnalyze } from '../../map/apex/apexRegex.js';
import type { ChainHop, EdgeData, EdgeObject, IntegrationEdge } from '../types.js';

const CALL = /\b([A-Za-z_]\w*)\s*\.\s*[A-Za-z_]\w*\s*\(/g;

/** Classes `body` calls as `ClassName.method(`, limited to `classNames`, excluding itself. Sorted. */
export function directCalls(self: string, body: string, classNames: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(CALL)) {
    if (m[1] !== self && classNames.has(m[1])) out.add(m[1]);
  }
  return [...out].sort();
}

/**
 * Union of objects touched by `classes` and the classes they call directly (one hop). Null when
 * none of `classes` could be read (namespaced, unreadable, or not found): that is "not read",
 * never "touches nothing".
 */
export function objectsFor(
  classes: readonly string[],
  bodies: ReadonlyMap<string, string>,
  labels: ReadonlyMap<string, string>,
): EdgeData | null {
  const names = new Set(bodies.keys());
  const read = new Set<string>();
  for (const c of classes) {
    const body = bodies.get(c);
    if (body === undefined) continue;
    read.add(c);
    for (const callee of directCalls(c, body, names)) read.add(callee);
  }
  if (read.size === 0) return null;

  const known = new Set(labels.keys());
  const touched = new Map<string, EdgeObject>();
  for (const c of read) {
    for (const [obj, ops] of regexAnalyze(bodies.get(c) ?? '', known)) {
      const o = touched.get(obj) ?? { name: obj, label: labels.get(obj) ?? null, reads: false, writes: false };
      if (ops.has('read')) o.reads = true;
      if (ops.has('create') || ops.has('update') || ops.has('delete')) o.writes = true;
      touched.set(obj, o);
    }
  }

  return {
    objects: [...touched.values()].sort((a, b) => a.name.localeCompare(b.name)),
    fromClasses: [...read].sort(),
    approximate: true,
  };
}

/**
 * Sets `data` and `startedBy` on every edge. `startedBy` is the chain's first Integration
 * Procedure: anatomy traces procedure to class to callout today, and nothing earlier. `data` is
 * null when the bodies or labels were not read, so a refused read never reads as "no data".
 */
export function annotateEdges(
  edges: readonly IntegrationEdge[],
  bodies: ReadonlyMap<string, string> | null,
  labels: ReadonlyMap<string, string> | null,
): IntegrationEdge[] {
  return edges.map((e) => {
    const procedure = e.via.find((h) => h.type === 'OmniProcess');
    const startedBy: ChainHop | null = procedure ? { ...procedure } : null;
    const classes = e.via.filter((h) => h.type === 'ApexClass').map((h) => h.name);
    const data = bodies !== null && labels !== null && classes.length > 0 ? objectsFor(classes, bodies, labels) : null;
    return { ...e, via: e.via.map((h) => ({ ...h })), data, startedBy };
  });
}
