// Sources the prefix registry matches against. Each read is independent: a permission gap on
// one must not blank the others, because a half-populated registry is still useful and a
// crashed command is not.
import type { IntelContext } from '../../lib/wire.js';
import type { Unavailable } from '../types.js';

export interface AppDetail {
  developerName: string;
  label: string | null;
  description: string | null;
}

export interface RegistrySourceNames {
  apps: string[];
  /** The same apps with what the org says about them. Feeds the map's plain-language context. */
  appDetails: AppDetail[];
  packages: string[];
  recordTypes: string[];
  /**
   * The population the prefix registry's frequency floor is calibrated against: every
   * org-authored Apex class and Flow, not just the subset that happens to make outbound
   * calls. Feeding the registry a narrower population (for example, only classes with a
   * callout) would bias `products` toward whatever makes outbound calls and silently drop
   * everything else.
   */
  componentNames: string[];
}

async function safe<T>(
  label: string,
  scope: string,
  notes: string[],
  unavailable: Unavailable[],
  fn: () => Promise<T[]>,
): Promise<T[]> {
  try {
    return await fn();
  } catch (e) {
    const detail = `${label} could not be read: ${e instanceof Error ? e.message : String(e)}`;
    notes.push(detail);
    unavailable.push({ scope, reason: 'failed', detail });
    return [];
  }
}

export async function collectProducts(
  ctx: IntelContext,
  notes: string[],
  unavailable: Unavailable[],
): Promise<RegistrySourceNames> {
  // NOTE: ToolingClient.query resolves to T[] directly. It has no `.records` and no
  // `.totalSize`, unlike SoqlClient.query which returns a QueryResult.
  // One read for the registry and the context both: a second query for the same rows could be
  // refused on its own and leave the two disagreeing about which apps exist.
  const appDetails = await safe('CustomApplication', 'products.apps', notes, unavailable, async () =>
    (await ctx.tooling.query<{ DeveloperName: string; Label?: string | null; Description?: string | null }>(
      'SELECT DeveloperName, Label, Description FROM CustomApplication WHERE NamespacePrefix = null',
    )).map((r) => ({
      developerName: r.DeveloperName,
      label: typeof r.Label === 'string' && r.Label.length > 0 ? r.Label : null,
      description: typeof r.Description === 'string' && r.Description.length > 0 ? r.Description : null,
    })),
  );
  appDetails.sort((a, b) => a.developerName.localeCompare(b.developerName));
  const apps = appDetails.map((a) => a.developerName);

  const packages = await safe('InstalledSubscriberPackage', 'products.packages', notes, unavailable, async () =>
    (await ctx.tooling.query<{ SubscriberPackage: { NamespacePrefix: string | null } }>(
      'SELECT SubscriberPackage.NamespacePrefix FROM InstalledSubscriberPackage',
    )).map((r) => r.SubscriberPackage?.NamespacePrefix ?? '').filter((s) => s.length > 0),
  );

  const recordTypes = await safe('RecordType', 'products.recordTypes', notes, unavailable, async () =>
    (await ctx.soql.queryAll<{ DeveloperName: string }>(
      "SELECT DeveloperName FROM RecordType WHERE SobjectType IN ('Case','Account')",
    )).map((r) => r.DeveloperName),
  );

  const apexClassNames = await safe('ApexClass', 'products.componentNames', notes, unavailable, async () =>
    (await ctx.tooling.query<{ Name: string }>(
      'SELECT Name FROM ApexClass WHERE NamespacePrefix = null',
    )).map((r) => r.Name),
  );

  const flowNames = await safe('FlowDefinition', 'products.componentNames', notes, unavailable, async () =>
    (await ctx.tooling.query<{ DeveloperName: string }>(
      'SELECT DeveloperName FROM FlowDefinition WHERE NamespacePrefix = null',
    )).map((r) => r.DeveloperName),
  );

  const componentNames = [...apexClassNames, ...flowNames].sort();

  return {
    apps,
    appDetails,
    packages: packages.sort(),
    recordTypes: recordTypes.sort(),
    componentNames,
  };
}
