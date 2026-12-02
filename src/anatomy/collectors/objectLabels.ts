// src/anatomy/collectors/objectLabels.ts
// Object API name to the label the org shows people, so the map can say "writes Acme Order"
// rather than "writes Acme_Order__c". Also the set of names the Apex regex may match: an
// identifier that is not an object here is never reported as one. 
import type { IntelContext } from '../../lib/wire.js';
import type { Unavailable } from '../types.js';

const PAGE = 2000;
/** A ceiling well above any real org, so a server that ignores the key cannot loop forever. */
const MAX_PAGES = 50;

/** Null when the read was refused: the map then shows no data rather than claiming none. */
export async function collectObjectLabels(
  ctx: IntelContext,
  notes: string[],
  unavailable: Unavailable[],
): Promise<Map<string, string> | null> {
  try {
    // EntityDefinition refuses queryMore, and a real org holds thousands of rows (5,016 on one
    // sandbox), so it is read in pages keyed on the last name seen rather than in one query.
    const out = new Map<string, string>();
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const where: string = after === null ? '' : ` WHERE QualifiedApiName > '${after.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
      const rows: Array<{ QualifiedApiName?: string; Label?: string }> = await ctx.tooling.query(
        `SELECT QualifiedApiName, Label FROM EntityDefinition${where} ORDER BY QualifiedApiName LIMIT ${PAGE}`,
      );
      for (const r of rows) {
        if (typeof r.QualifiedApiName !== 'string' || r.QualifiedApiName.length === 0) continue;
        out.set(r.QualifiedApiName, typeof r.Label === 'string' && r.Label.length > 0 ? r.Label : r.QualifiedApiName);
      }
      const last = rows[rows.length - 1]?.QualifiedApiName;
      if (rows.length < PAGE || typeof last !== 'string') break;
      after = last;
    }
    return out;
  } catch (e) {
    const detail = `Object labels could not be read: ${e instanceof Error ? e.message : String(e)}`;
    notes.push(detail);
    unavailable.push({ scope: 'context.objectLabels', reason: 'failed', detail });
    return null;
  }
}
