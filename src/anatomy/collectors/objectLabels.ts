// src/anatomy/collectors/objectLabels.ts
// Object API name to the label the org shows people, so the map can say "writes Acme Order"
// rather than "writes Acme_Order__c". Also the set of names the Apex regex may match: an
// identifier that is not an object here is never reported as one. Read the same way, unpaged, as
// `src/discover/objectResolver.ts` reads EntityDefinition.
import type { IntelContext } from '../../lib/wire.js';
import type { Unavailable } from '../types.js';

/** Null when the read was refused: the map then shows no data rather than claiming none. */
export async function collectObjectLabels(
  ctx: IntelContext,
  notes: string[],
  unavailable: Unavailable[],
): Promise<Map<string, string> | null> {
  try {
    const rows = await ctx.tooling.query<{ QualifiedApiName?: string; Label?: string }>(
      'SELECT QualifiedApiName, Label FROM EntityDefinition',
    );
    const out = new Map<string, string>();
    for (const r of [...rows].sort((a, b) => String(a.QualifiedApiName).localeCompare(String(b.QualifiedApiName)))) {
      if (typeof r.QualifiedApiName !== 'string' || r.QualifiedApiName.length === 0) continue;
      out.set(r.QualifiedApiName, typeof r.Label === 'string' && r.Label.length > 0 ? r.Label : r.QualifiedApiName);
    }
    return out;
  } catch (e) {
    const detail = `Object labels could not be read: ${e instanceof Error ? e.message : String(e)}`;
    notes.push(detail);
    unavailable.push({ scope: 'context.objectLabels', reason: 'failed', detail });
    return null;
  }
}
