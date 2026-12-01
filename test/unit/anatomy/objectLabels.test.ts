// test/unit/anatomy/objectLabels.test.ts
import { describe, it, expect } from '@jest/globals';
import { mockIntelContext, mockTooling } from '../helpers/mocks.js';
import { collectObjectLabels } from '../../../src/anatomy/collectors/objectLabels.js';
import type { Unavailable } from '../../../src/anatomy/types.js';

describe('collectObjectLabels', () => {
  it('maps each object API name to its label', async () => {
    const seen: string[] = [];
    const out = await collectObjectLabels(
      mockIntelContext({ tooling: mockTooling([
        { test: (s) => { seen.push(s); return true; }, records: [
          { QualifiedApiName: 'Acme_Order__c', Label: 'Acme Order' },
          { QualifiedApiName: 'Account', Label: 'Account' },
        ] },
      ]) }),
      [],
      [],
    );
    expect(seen).toEqual(['SELECT QualifiedApiName, Label FROM EntityDefinition']);
    expect(out?.get('Acme_Order__c')).toBe('Acme Order');
    expect(out?.size).toBe(2);
  });

  it('returns null and records the refusal rather than throwing', async () => {
    const notes: string[] = [];
    const unavailable: Unavailable[] = [];
    const out = await collectObjectLabels(
      mockIntelContext({ tooling: mockTooling([{ test: () => true, error: new Error('INSUFFICIENT_ACCESS') }]) }),
      notes,
      unavailable,
    );
    expect(out).toBeNull();
    expect(unavailable).toEqual([expect.objectContaining({ scope: 'context.objectLabels', reason: 'failed' })]);
    expect(notes.join(' ')).toContain('Object labels');
  });
});
