// src/anatomy/types.ts
// Shape of the anatomy artifact -- what `sf intel anatomy --json` emits, and what View A and
// `buildAnatomyFragment` are both built from. Until 1.0 it was also written to `anatomy.json`;
// that file is retired, the shape is not. Data only, no logic, so every consumer agrees on one
// definition.

/**
 * How an integration edge was proven to exist. Independent of who owns it.
 *
 * `endpointOnly` covers two shapes of incomplete-but-real evidence, not just one: a
 * `NamedCredential`/`RemoteProxy` that names a destination with no code path found to it, and
 * (since one side of the pair is still missing either way) a scanned element that confirms an
 * integration point exists, such as a REST Action, whose config carries no usable credential.
 * Neither claims a resolution mechanism succeeded, which is why the value is safe for both:
 * the alternative of leaving a credential-less REST Action as `namedCredential` asserts a
 * named endpoint was found when none was.
 */
export type Detection = 'namedCredential' | 'apexCallout' | 'remoteActionChain' | 'endpointOnly';

/** How an edge was traced to a product. Independent of how strongly it was detected. */
export type Attribution = 'prefixMatch' | 'packageOwner' | 'unattributed';

export interface ChainHop {
  type: 'OmniProcess' | 'ApexClass' | 'NamedCredential' | 'RemoteProxy';
  name: string;
}

export interface Product {
  key: string;
  label: string;
  source: 'app' | 'package' | 'recordType';
  componentCount: number;
  prefixes: string[];
}

export interface Persona {
  profile: string;
  licence: string;
  activeUsers: number;
  landingApp: string | null;
}

export interface Channel {
  type: 'site' | 'app' | 'console' | 'api';
  name: string;
  status: string;
}

export interface Capabilities {
  apexClasses: number;
  apexTriggers: number;
  flows: number;
  lwc: number;
  aura: number;
  /** Custom platform event sObjects defined in the org, by API name. */
  platformEvents: string[];
  /**
   * Change event entities this org has actually selected for Change Data Capture, on the
   * standard `ChangeEvents` channel or any custom one, read from `PlatformEventChannelMember`.
   *
   * Not "every object that supports CDC". Version 1 of this artifact meant the latter, which is
   * a property of the platform rather than of the org: it read 419 on an org where CDC was
   * switched off entirely. An empty array here means no entity is publishing change events.
   */
  changeDataCapture: string[];
  namedCredentials: number;
  externalDataSources: number;
  remoteSites: number;
  /** False is a finding, not a default. Bounds who can consume the delivery allocation. */
  eventRelayConfigured: boolean;
}

export interface SsoConfig {
  type: 'saml' | 'authProvider';
  issuer: string | null;
  identityMapping: string | null;
  userProvisioning: boolean;
}

export interface Identity {
  ssoConfigs: SsoConfig[];
  loginsByType: Array<{ application: string; loginType: string; count: number }>;
}

export interface IntegrationEdge {
  endpoint: string | null;
  from: string | null;
  via: ChainHop[];
  detection: Detection;
  attribution: Attribution;
  /**
   * Objects the Apex behind this edge reads or writes, one call deep. Null when the Apex bodies
   * or object labels were not read, or the chain holds no Apex class. Optional only because
   * edges exist before annotation; every edge in the artifact carries the key.
   */
  data?: EdgeData | null;
  /** The first Integration Procedure in `via`: what starts the call, when the chain names it. */
  startedBy?: ChainHop | null;
}

/** Where a plain-language value came from. `stated` is reserved for the context file (phase B). */
export type ContextSource = 'orgDescription' | 'orgLabel' | 'catalogue' | 'derived' | 'stated';

/** Plain language for a box or line, always with its source, so an architect can defend it. */
export interface ContextText {
  text: string;
  source: ContextSource;
}

export interface ProductContext {
  plain: ContextText | null;
  /** Labels of every matching app when no single app could be picked for the product. */
  candidates: string[];
}

export interface DestinationContext {
  type: 'NamedCredential' | 'RemoteProxy';
  name: string;
  plain: ContextText | null;
  systemKind: ContextText | null;
  /** Registrable domain of the endpoint. Shown in the readout only, never on the map. */
  domain: string | null;
}

export interface CallerContext {
  /** Set when the app is one Salesforce itself provides. */
  salesforceKind: ContextText | null;
}

/**
 * What the org says about its integrations in its own words, plus the fixed catalogues. Lives in
 * the artifact and the HTML report only: descriptions are free text, so none of it reaches the
 * fragment or the scrubbed exports.
 */
export interface IntegrationContext {
  /** By product key. */
  products: Record<string, ProductContext>;
  /** By `${type}:${name}`, so a credential and a remote site sharing a name keep their own text. */
  destinations: Record<string, DestinationContext>;
  /** By inbound app name. */
  callers: Record<string, CallerContext>;
}

export interface EdgeObject {
  name: string;
  label: string | null;
  reads: boolean;
  writes: boolean;
}

/** Objects touched by Apex, found by reading the code with a regex: approximate by construction. */
export interface EdgeData {
  objects: EdgeObject[];
  fromClasses: string[];
  approximate: true;
}

/**
 * What a Connected App's evidence says about it. `unverified` is not a softer `configuredOnly`:
 * it means the run could not see enough to tell, because the user sees only part of the tokens
 * or the token read was refused. "No token" is evidence of disuse only when every token is visible.
 */
export type InboundStatus = 'inUse' | 'configuredOnly' | 'unverified';

/** A system calling into the org over OAuth, under the name the org holds for it. */
export interface InboundApp {
  name: string;
  /** Exact match to a `ConnectedApplication.Name`. False for an app seen only in tokens or logins. */
  configured: boolean;
  /** Null when `OauthToken` was not read. */
  tokens: number | null;
  /** Summed `OauthToken.UseCount`: lifetime, not windowed. Null when `OauthToken` was not read. */
  lifetimeUses: number | null;
  /** Latest `OauthToken.LastUsedDate`, as YYYY-MM-DD. */
  lastUsed: string | null;
  /** OAuth (`Remote Access 2.0`) logins in the last 90 days. */
  logins90d: number;
  /** Product key, by the app name's first word. */
  product: string | null;
  status: InboundStatus;
}

export interface Inbound {
  /** Sorted by logins90d, then lifetimeUses, both descending, then name. */
  apps: InboundApp[];
  /** Null when not read. */
  externalClientApps: number | null;
  /** `Other Apex API` logins: counted, never drawn, since they name no application. */
  otherApiLogins: number;
  /** Whether this user sees every user's tokens. Not an `Unavailable` reason: sf-core types those for the fragment. */
  tokenVisibility: 'all' | 'partial';
}

/** Why a piece of the artifact is absent. `deferred` means this phase never gathers it; `failed` means a read was attempted and refused or errored. */
export type UnavailableReason = 'deferred' | 'failed';

export interface Unavailable {
  /** Stable machine key naming what is missing, dotted to match the artifact field it affects, for example 'channels.network' or 'capabilities.apexClasses'. */
  scope: string;
  reason: UnavailableReason;
  /** Human detail, including the underlying error message where there was one. */
  detail: string;
}

export interface AnatomyCoverage {
  apexBodiesScanned: number;
  apexBodiesUnreadable: number;
  omniElementsScanned: number;
  /**
   * Distinct Integration Procedure names reached by a scanned element on its active version,
   * not distinct OmniProcess ids (OmniProcess rows are versions; several can share one name).
   */
  omniProceduresWithIntegrationElements: number;
  /** Elements excluded because they sit on a superseded (inactive) Integration Procedure version. */
  omniElementsSkippedSuperseded: number;
  prefixesUnresolved: string[];
  notes: string[];
  /**
   * The structured counterpart to `notes`: what is missing, as data rather than prose. `notes`
   * stays prose for a human reading the terminal summary; `unavailable` is what consumers (View
   * A among them) key off, so a reworded note can never silently break a band's emptiness
   * classification. Sorted by `scope` for determinism.
   */
  unavailable: Unavailable[];
}

export interface AnatomyArtifact {
  /**
   * 2 since `capabilities.changeDataCapture` changed meaning from "objects the platform supports
   * CDC for" to "entities this org enabled CDC on". Bumped because the key kept its name while
   * the number behind it changed by two orders of magnitude, and a consumer holding both a v1
   * and a v2 artifact would otherwise read that as CDC having been switched off.
   */
  version: 2;
  provenance: { generatedAt: string; orgId: string; toolVersion: string; apiVersion: string };
  products: Product[];
  personas: Persona[];
  channels: Channel[];
  capabilities: Capabilities;
  identity: Identity;
  edges: IntegrationEdge[];
  inbound: Inbound;
  /** Additive in 3.2: plain-language context. Not in the fragment. */
  context: IntegrationContext;
  coverage: AnatomyCoverage;
}

/** Output of buildPrefixRegistry. `unresolved` is reported, never used for attribution. */
export interface PrefixRegistry {
  /** prefix token, uppercased, to product key */
  byPrefix: Map<string, string>;
  products: Product[];
  unresolved: string[];
}
