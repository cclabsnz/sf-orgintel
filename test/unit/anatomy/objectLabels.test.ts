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
    expect(seen).toEqual(['SELECT QualifiedApiName, Label FROM EntityDefinition ORDER BY QualifiedApiName LIMIT 2000']);
    expect(out?.get('Acme_Order__c')).toBe('Acme Order');
    expect(out?.size).toBe(2);
  });

  it('pages by name, since EntityDefinition refuses queryMore', async () => {
    const names = Array.from({ length: 4500 }, (_, i) => `Obj${String(i).padStart(5, '0')}__c`);
    const asked: string[] = [];
    const tooling = {
      query: async <T>(soql: string): Promise<T[]> => {
        asked.push(soql);
        const after = /QualifiedApiName > '([^']+)'/.exec(soql)?.[1] ?? '';
        return names.filter((n) => n > after).slice(0, 2000).map((n) => ({ QualifiedApiName: n, Label: n })) as T[];
      },
    };
    const labels = await collectObjectLabels(mockIntelContext({ tooling: tooling as never }), [], []);
    expect(labels?.size).toBe(4500);
    expect(asked).toEqual([
      'SELECT QualifiedApiName, Label FROM EntityDefinition ORDER BY QualifiedApiName LIMIT 2000',
      "SELECT QualifiedApiName, Label FROM EntityDefinition WHERE QualifiedApiName > 'Obj01999__c' ORDER BY QualifiedApiName LIMIT 2000",
      "SELECT QualifiedApiName, Label FROM EntityDefinition WHERE QualifiedApiName > 'Obj03999__c' ORDER BY QualifiedApiName LIMIT 2000",
    ]);
  });

  it('escapes a backslash and a quote in the name it pages from', async () => {
    const asked: string[] = [];
    const first = Array.from({ length: 2000 }, (_, i) => ({ QualifiedApiName: i === 1999 ? "A\\b'c" : `A${i}`, Label: 'x' }));
    const tooling = {
      query: async <T>(soql: string): Promise<T[]> => {
        asked.push(soql);
        return (asked.length === 1 ? first : []) as T[];
      },
    };
    await collectObjectLabels(mockIntelContext({ tooling: tooling as never }), [], []);
    expect(asked[1]).toContain("WHERE QualifiedApiName > 'A\\\\b\\'c'");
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
