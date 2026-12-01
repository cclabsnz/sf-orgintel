// test/unit/anatomy/edgeData.test.ts
import { describe, it, expect } from '@jest/globals';
import { annotateEdges, directCalls, objectsFor } from '../../../src/anatomy/context/edgeData.js';
import type { IntegrationEdge } from '../../../src/anatomy/types.js';

const LABELS = new Map([
  ['Account', 'Account'],
  ['Acme_Order__c', 'Acme Order'],
  ['Zed__c', 'Zed'],
]);

const BODIES = new Map([
  ['AcmeConnector', "public class AcmeConnector { void go(){ String u = 'callout:ACME_OG'; AcmeHelper.save(); } }"],
  ['AcmeHelper', 'public class AcmeHelper { static void save(){ List<Account> a = [SELECT Id FROM Account]; ' +
    'Acme_Order__c o = new Acme_Order__c(); insert o; AcmeDeep.run(); } }'],
  ['AcmeDeep', 'public class AcmeDeep { static void run(){ Zed__c z = new Zed__c(); insert z; } }'],
]);

describe('directCalls', () => {
  it('finds ClassName.method( calls to known classes, excluding itself', () => {
    const body = 'AcmeHelper.save(x); AcmeHelper . load(); Other.go(); AcmeConnector.self();';
    expect(directCalls('AcmeConnector', body, new Set(['AcmeHelper', 'AcmeConnector']))).toEqual(['AcmeHelper']);
  });
});

describe('objectsFor', () => {
  it('reaches the objects a thin connector touches through the class it calls', () => {
    expect(objectsFor(['AcmeConnector'], BODIES, LABELS)).toEqual({
      objects: [
        { name: 'Account', label: 'Account', reads: true, writes: false },
        { name: 'Acme_Order__c', label: 'Acme Order', reads: false, writes: true },
      ],
      fromClasses: ['AcmeConnector', 'AcmeHelper'],
      approximate: true,
    });
  });

  it('stops one call deep', () => {
    const d = objectsFor(['AcmeConnector'], BODIES, LABELS);
    expect(d.objects.map((o) => o.name)).not.toContain('Zed__c');
    expect(d.fromClasses).not.toContain('AcmeDeep');
  });

  it('skips a class with no body without throwing', () => {
    expect(objectsFor(['Missing'], BODIES, LABELS)).toEqual({ objects: [], fromClasses: [], approximate: true });
  });

  it('never returns a name that is not a known object', () => {
    const bodies = new Map([['A', 'public class A { void r(){ [SELECT Id FROM Unknown_Thing__c]; } }']]);
    expect(objectsFor(['A'], bodies, LABELS).objects).toEqual([]);
  });
});

const edge = (via: IntegrationEdge['via']): IntegrationEdge =>
  ({ endpoint: 'ACME_OG', from: 'ACME', via, detection: 'remoteActionChain', attribution: 'prefixMatch' });

describe('annotateEdges', () => {
  it('sets what starts the chain and what its Apex touches', () => {
    const [e] = annotateEdges(
      [edge([{ type: 'OmniProcess', name: 'AcmeCheckoutFlow' }, { type: 'ApexClass', name: 'AcmeConnector' }])],
      BODIES,
      LABELS,
    );
    expect(e.startedBy).toEqual({ type: 'OmniProcess', name: 'AcmeCheckoutFlow' });
    expect(e.data).toEqual(objectsFor(['AcmeConnector'], BODIES, LABELS));
  });

  it('names no starter when the chain has no Integration Procedure', () => {
    const [e] = annotateEdges([edge([{ type: 'ApexClass', name: 'AcmeConnector' }])], BODIES, LABELS);
    expect(e.startedBy).toBeNull();
  });

  it('has no data for a chain with no Apex class', () => {
    const [e] = annotateEdges([edge([{ type: 'NamedCredential', name: 'ACME_OG' }])], BODIES, LABELS);
    expect(e.data).toBeNull();
  });

  it('has no data when bodies or labels were not read, but still names the starter', () => {
    const via: IntegrationEdge['via'] = [{ type: 'OmniProcess', name: 'P' }, { type: 'ApexClass', name: 'AcmeConnector' }];
    for (const [b, l] of [[null, LABELS], [BODIES, null]] as const) {
      const [e] = annotateEdges([edge(via)], b, l);
      expect(e.data).toBeNull();
      expect(e.startedBy).toEqual({ type: 'OmniProcess', name: 'P' });
    }
  });

  it('does not mutate its input', () => {
    const input = [edge([{ type: 'OmniProcess', name: 'P' }, { type: 'ApexClass', name: 'AcmeConnector' }])];
    const before = JSON.stringify(input);
    const [out] = annotateEdges(input, BODIES, LABELS);
    expect(JSON.stringify(input)).toBe(before);
    expect(out.via).not.toBe(input[0].via);
  });
});
