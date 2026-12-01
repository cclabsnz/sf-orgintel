# Changelog

All notable changes to `@cclabsnz/sf-orgintel` are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) loosely, and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

From `0.2.0` onward each entry mirrors the
[GitHub Release](https://github.com/cclabsnz/sf-orgintel/releases) for that tag, which is the
canonical published note and carries the provenance attestation and CycloneDX SBOM for the build.

## [Unreleased]

View B now says what each integration is, in the org's own words, and what data its code touches.
A minor: the anatomy artifact gains an additive `context` block and per-edge `data` and
`startedBy`; `version` stays 2 and `anatomy-fragment.json` is unchanged.

### Added

- **Plain-language context on the integration map.** Each box leads with what the org says the
  thing is (an app's description or label, a Named Credential's label, a Remote Site's
  description) and keeps its API name beneath. Destinations name their system when the endpoint's
  domain is in a short built-in catalogue (MuleSoft CloudHub, SharePoint, Slack, AWS and others).
  The readout says where every statement came from. Nothing is reworded or generated, and any URL
  in a description is cut to its domain.
- **What data a call touches.** Each in-use outbound line names the objects its Apex reads and
  writes, one call deep, from the code anatomy already reads. On a real sandbox the classes making
  callouts touched almost nothing themselves; the objects sat in the helpers they call. Marked
  approximate.
- **What starts a call**, when the traced chain names an Integration Procedure.
- **Salesforce's own apps grouped.** Connected Apps Salesforce provides (CLI, Data Loader,
  Workbench, the mobile apps and others) fold into one box, so the org's real integrations are not
  buried under them.
- **The boxes-and-lines map.** View B is redrawn as callers, products and destinations joined by
  lines whose dash shows the evidence and whose weight shows use. Items with no use found fold into
  one box per row, every member listed in the readout.

### Changed

- **Two-way** now means calls are in use in both directions, and product boxes count what is in
  use rather than everything configured.

### Permissions

- Widened reads on `CustomApplication` (`Label`, `Description`), `NamedCredential` (`MasterLabel`,
  `Endpoint`) and `RemoteProxy` (`Description`, `EndpointUrl`), and a new paged read of
  `EntityDefinition` (`QualifiedApiName`, `Label`). See [PERMISSIONS.md](PERMISSIONS.md).

## [3.1.0] — 2026-11-29

`intel anatomy --html` now draws what an org talks to, in both directions. A minor: the anatomy
artifact gains an additive `inbound` section and `anatomy-fragment.json` is unchanged.

### Added

- **View B, the integration map**, in `intel anatomy --html`: inbound callers, products and the
  org, and outbound destinations, each connection marked in use or configured only. On a real
  production org it drew the two product-owned inbound callers level with their products, and
  listed the long-dormant token holders apart from the apps in daily use. Nothing is capped, and
  calls that name no destination are listed instead of dropped.
- **Inbound callers in the anatomy artifact** (`inbound`, additive; `version` stays 2): Connected
  Apps, OAuth token counts and last use, and 90-day OAuth logins per app, joined by exact name.
  Logins and tokens are independent evidence: a JWT bearer or client-credentials caller can log in
  thousands of times and hold no token at all.

### Security

- **`@salesforce/core` raised to `^9.6.0`**, which resolves the high-severity `undici` (TLS
  certificate validation bypass, TLS renegotiation denial of service) and `zod` advisories that
  reached this package through it.

## [3.0.0] — 2026-10-12

`intel anatomy` now maps an org's integrations. On a real Health Cloud sandbox,
`anatomy-fragment.json` carried 4 of 59 integration edges; it now carries 32, with the external
systems they reach as nodes. View A also stops drawing a refused read as a measured zero for a
user who cannot see setup.

**This is a major because `anatomy-fragment.json` changes shape** (`docs/RELEASE.md`): a new
`integration` node kind, integration edges from `apexClass.*` and `org.root` as well as products,
and no more `anatomy.edges.remoteProxy` coverage entry. It requires `@cclabsnz/sf-core` 0.9.0 or
later on whichever side merges the fragments, since the `integration` kind changed owner there.

### Changed

- **`anatomy-fragment.json` carries most of the org's integrations, not 4 of 59.** An integration
  edge used to need both a product and a Named Credential hop, so on a real Health Cloud sandbox 55
  of 59 were dropped. What changed:
  - **The source** is now the product the call was traced to; otherwise the Apex class making it
    (`apexClass.*`, the node `intel map` emits); otherwise, for a destination configured but never
    found being called, `org.root`.
  - **The destination** is a Named Credential (`ncred.*`) or a Remote Site Setting, emitted as a
    new `integration.<SiteName>` node. sf-core 0.9.0 gives sf-orgintel that kind.
  - **Destinations are keyed by metadata names,** never endpoint strings, so no external hostname
    enters the graph.

  On the sandbox: 32 integration links instead of 4, and 20 integration nodes. What's still left
  out is counted precisely.

  **This changes `anatomy-fragment.json`'s shape:** new node kind, new edge sources, and the
  `anatomy.edges.remoteProxy` coverage entry is gone. It also requires `@cclabsnz/sf-core`
  0.9.0.

### Fixed

- **A refusal no longer reads as a measured zero for a user who cannot see setup.** Such a user
  cannot read `Organization`. For them:
  - "sObject type 'X' is not supported" is a failed read, not an absent feature;
  - a zero setup count is marked not read, while a non-zero count stands as a lower bound;
  - an empty platform-event list is marked not read.

  View A now draws those tiles hatched "not read" instead of a confident 0. Measured as a
  restricted user: the eight capability tiles and three ops tiles. Users who can see setup are
  unaffected.
- **90-day record counts are taken for business objects only.** Counting a custom metadata type by
  `CreatedDate` always fails, so every run that touched configuration reported false
  `map.recordCounts` failures (20 on a real sandbox). Configuration, events and setup objects are
  no longer counted.

## [2.0.0] — 2026-10-12

`intel map` now describes the org a Salesforce architect would recognise. It used to count every
pair of objects any Apex class or flow touched, test classes included, and to treat `User`,
`RecordType` and `Share` objects as peers of the business model. On a real Health Cloud sandbox it
reported 212 objects and 2,171 coupled pairs in 57 domains. This release reports 95 business
objects and 620 couplings in 17 domains, and states the rest as what those objects depend on.

**This is a major because `graph-fragment.json` changes shape and meaning** (`docs/RELEASE.md`).
If you read it:

- **`couples` edges join business objects only.** For an unchanged org, expect fewer pairs and
  different endpoints.
- **Pairs with an actor, record type, setup object, configuration, event or reference data** are
  new `uses` edges, each carrying `attrs.roles`.
- **Each touched object's role and its evidence** arrive as `attrs.orgintel.objectRole` once
  merged, together with new `map.objectRoles.*` and `map.apexClasses.tests` coverage entries.

If you import the package, `IntelContext.orgInfo` is now `OrgInfo | null`. The HTML report of a
run with no roles decided is unchanged, byte for byte.

### Changed

- **`intel map` classifies objects from platform evidence, and only business pairs are
  couplings.** Each object this run touches gets a role from sf-core's `classifyObject`, decided
  from what the platform reports, never from its name:
  - `describeGlobal`'s parent entity, plus layout and trigger capability;
  - the `EntityDefinition` sharing model;
  - what the `OwnerId`, `CreatedById` and `RecordTypeId` fields point at;
  - whether production automation only reads the object.

  What that changes:
  - **Companions fold into their parent.** `AccountShare` counts as `Account`.
  - **Pairs with an actor, a record type, setup, configuration, an event or reference data** are
    written as `uses` edges instead of `couples`, and the report states them in a new "What the
    business objects depend on" section.
  - **Each object's role and its evidence** are contributed as `attrs.orgintel.objectRole`.
  - **A refused fact read degrades to `unclassified`,** recorded under `map.objectRoles.*`. An
    unclassified object stays among the couplings.

  On a real Health Cloud sandbox, together with the test-class fix below, the map went from 212
  objects and 2,171 coupled pairs in 57 domains to 95 objects and 620 pairs in 17 domains, with
  `User` and `RecordType` out of the backbones. **Expect `couples` counts, domains and backbones to
  change for an unchanged org.** Specified in `docs/OBJECT_ROLES_SPEC.md`.

### Fixed

- **Apex test classes are no longer analysed as production automation.** A test class inserts
  fixture data for many objects at once, so its object references are not couplings in the running
  org. On a real Health Cloud sandbox 445 classes were tests, and excluding them took the map from
  2,171 coupled pairs to 1,231. A class is a test when the platform marks it so (the SymbolTable's
  `IsTest` annotation or `testMethod` modifier, or an `@isTest` class declaration in the body),
  never by name. Test classes are listed but not analysed, and reported once in the notes and as a
  `map.apexClasses.tests` coverage entry. **Expect `apexClassesAnalyzed` and every coupling count
  to drop** for an unchanged org.
- **"Top process backbones" in the terminal summary lists the heaviest couplings.** It printed the
  first eight edges in id order, which on a real org meant weight-1 pairs whose names sorted first.
- **`intel map` and `intel anatomy` run for a user without View Setup and Configuration.** Every
  command read `Organization` first, and the platform refuses that object to such a user, so the
  tool stopped before reading anything. That ruled out running it as the restricted users whose
  view of an org it exists to describe. Both commands now take the org id from the connection's
  auth info, name the org by its id, and say why in the run's notes. `intel probe` and
  `intel discover` report edition and sandbox status, which cannot be guessed, so they still
  stop, now naming the missing permission instead of printing the platform's bare
  `sObject type 'Organization' is not supported`. `IntelContext.orgInfo` is now `OrgInfo | null`.
- **`intel anatomy` reads Sites again.** From `0.3.0` the channels collector queried
  `SELECT Name, SiteName, Status FROM Site`. `Site` has no `SiteName` column (the field belongs to
  `RemoteProxy`), so the read was refused with `INVALID_FIELD` on every org, and the channels band
  reported a failed read even where the org had sites. It now reads `Name`, `MasterLabel` and
  `Status`: `MasterLabel` is the label shown as the channel name, and `Name`, the site's unique
  technical name, keys the `site.*` node. The unit fixture had invented the missing column, which
  is how this shipped green; the new test's mock refuses any column `Site` does not have, as the
  org does. Found by running View A against a live org.
- **`graph-fragment.json` now marks what `intel map` dropped.** The fragment hardcoded an empty
  `coverage`, so every drop the run detected reached the terminal and the HTML report and stopped
  there. Merged with `intel anatomy`'s census, a refused `FlowDefinitionView` read looked the same
  as an org with no active flows: `analysed.flows: 0` and nothing to explain it. Each drop is now
  also a `coverage.unavailable` entry, the same wiring `anatomy-fragment.json` already had.
  `failed` means the read was tried and refused. `deferred` means it was never tried.

  | Scope | Reason | When |
  | --- | --- | --- |
  | `map.flows` | failed | the flow listing was refused |
  | `map.flows.managed` | deferred | managed-package flows, whose metadata is never requested |
  | `map.flows.metadata` | failed | one entry per flow whose metadata was refused, empty or unparseable |
  | `map.flows.subflows` | deferred | referenced subflows that were never retrieved, so their touches are not inherited |
  | `map.apexClasses` | failed | the class listing was refused |
  | `map.apexClasses.unreadable` | failed | classes with neither a readable body nor a `SymbolTable` |
  | `map.apexTriggers` | failed | the trigger listing was refused |
  | `map.apexTriggers.unresolvedObject` | failed | one entry per trigger whose object could not be resolved |
  | `map.automationCounts.<field>` | failed | a refused automation query, so that count is an unmeasured `0` on every object |
  | `map.recordCounts` | deferred | the sweep was capped by `--max-node-counts` |
  | `map.recordCounts` | failed | 90-day counts that were refused and fell back to `0` |
  | `map.objects` | failed | the sObject catalog was refused |

  Entries are sorted by scope, then reason, then detail, so the bytes stay stable across runs
  even though flow metadata is fetched concurrently. A run that drops nothing still writes an
  empty `coverage`.
- **Two silent fallbacks in `intel map` are now reported.** A refused 90-day record count was
  stored as `0` with no note anywhere. A refused sObject catalog read meant running with no
  known-object set, which pushes every Apex class onto the regex fallback, also without a note.
  Both now appear in the run's notes and in the fragment's coverage.

## [1.0.0]

Both analysis commands now state **what they analysed against what they listed**, rather than a
count that implies coverage it does not have. `intel map` reported that it analysed 210 flows
without saying how many the org holds, which reads as completeness and is not. The numbers were
already known at retrieval time on both sides, so this costs no extra org read.

This release also retires the three legacy per-tool artifacts, deprecated since `0.3.0`: see
**Removed** below before upgrading.

**If you are upgrading, expect numbers to move for an unchanged org.** `Apex classes: 412 of 412`
becomes something like `398 of 412`, because a class nobody could read is no longer counted as one
that was analysed. Nothing about the coupling analysis itself changed. On a managed-heavy org,
`graph-fragment.json` will show fewer `apexClass` nodes because classes that could never be read
are no longer counted as analysed.

### Added

- **`intel map` states the denominator wherever it states a count.** The HTML report reads
  `Flows analysed: 210 of 340` and `Apex classes / triggers: 398 of 412 / 27 of 29`; `--json`
  gains `flowsListed`, `apexClassesListed` and `apexTriggersListed` alongside the existing
  `*Analyzed` fields. The two answer different questions — how much of this exists, and how much
  of it reached the graph — and the difference is the coverage fact neither number states alone.
  (#25)
- **`graph-fragment.json` contributes `analysed` to `org.root`**: the flow, Apex class and Apex
  trigger counts this run actually parsed. Deliberately not the org's totals, which `intel
  anatomy` contributes to the same node as a census from `COUNT(Id)` aggregates. A consumer
  merging both fragments can now compute the gap between them, which is the reconciliation
  neither command could express on its own. (#25)
- **A refused capability count is marked in `anatomy-fragment.json`.** `collectCapabilities`
  returns `0` from a refused `COUNT(Id)` and records the refusal in the artifact's
  `coverage.unavailable`; the fragment never received that list, so a refused census contributed
  an unmarked `0` to `org.root`. A consumer subtracting analysed from census would have computed
  a negative gap with nothing in the graph explaining why. The collectors' entries now travel
  into the fragment's own `coverage.unavailable`, merged with the ones it derives itself and
  keeping `failed` distinct from `deferred`. (#25)
- **The navigation levels are now a view spec**, resolved into L0 and L1 coordinates from the
  merged graph rather than read from a stored artifact, and proven (while `landscape-manifest.json`
  still existed) to reproduce exactly the coordinates it carried. Coordinates are the whole of the
  claim: the view resolves L0 and L1 positions, and does not reproduce the manifest's `label`,
  `objects`, `metrics`, `graphRef` or `anchorObject` — see Removed below. The spec declares only
  the two levels that resolve, because `L2_process`, `L3_transition` and `L4_component` have
  shipped since `0.1.0` carrying a null reference, a bare `reserved` flag and an empty array
  respectively. (#26)

### Changed

- **An Apex class nobody could read no longer counts as one that was analysed.** The class path
  was a map with no drop, so the analysed figure was a copy of the listed figure and
  `Apex classes: 412 of 412` was a tautology on every successful run. A class whose body is
  withheld — the platform returns the literal `(hidden)` for managed-package code — and whose
  `SymbolTable` is withheld too has nothing for the analyser to read: it yields no objects and
  contributes no edge to either the coupling graph or the fragment. Such classes are now counted
  as listed but not analysed, dropped from the population the graph is built from, and reported
  in one aggregated note rather than one per class, which on a managed-heavy org would drown the
  report it is meant to qualify. This is the "classes nobody could read" half of the coverage gap,
  and it was previously invisible.
  Triggers are unchanged and deliberately so: a trigger whose body is withheld but whose object
  resolves still reaches the graph, as a node carrying the object it fires on and as an entry in
  that object's order-of-execution timeline. The object, not the body, is the analysable fact
  about a trigger, so an unresolvable object stays the only drop. (#25)
- **`renderMapHtml` takes a `CouplingView`, and `couplingViewOf` is how you get one.**
  `MapReportInput.couplingGraph` was a `CouplingGraph`; that model is deleted, so the renderer now
  reads a view adapted from the fragment. `couplingViewOf` and the `CouplingView`,
  `CouplingViewNode` and `CouplingViewEdge` types are exported from the package root for this, so
  the public path into the renderer is complete: `runMap(...)` gives a `fragment`,
  `couplingViewOf(fragment)` gives the view, and that is what `renderMapHtml` renders. The
  pre-1.0 route, `assembleCouplingArtifacts(input).couplingGraph` straight into `renderMapHtml`,
  is gone with the model. The rendered HTML is unchanged, and the reason is that the view carries
  the same facts in the same order: the same node population (the objects appearing in a `couples`
  edge, which is what `buildNodes` collected), the same `layer` from the same classifier, and the
  same edges in the fragment's own order, which is the merged order `couplingGraph.edges` had.
  `test/unit/report/renderGolden.test.ts` pins that byte for byte for its fixture org, which is as
  far as a golden reaches. What moved is more than the argument's type: `CouplingView` is a
  narrower shape than `CouplingGraph`, dropping the `custom` flag `CouplingGraphNode` carried. The
  map report never read it, which is why the HTML does not move, but a caller reading
  `MapReportInput.couplingGraph.nodes` for its own purposes will find it gone.
- **`ROADMAP.md` withdraws "give the seven counts real producers".** The seven org-wide counts are
  a census over the whole org, permanently, and stay measurements contributed onto `org.root`. A
  graph-derived count does not restate them, it understates them, by exactly the flows nobody
  activated and the classes nobody could read. What was actually missing was the reconciliation
  above, not a producer. (#25)

### Removed

- **`coupling-graph.json`, `landscape-manifest.json` and `anatomy.json` are no longer written.**
  The deprecation notice in `0.3.0` announced this; the `0.x` line was the migration window.
  `graph-fragment.json` and `anatomy-fragment.json` carry the same facts in a schema shared with
  `sf-orgviz`.
- **Five fields of `landscape-manifest.json` are withdrawn, not replaced.** The navigation view
  reproduces the L0 and L1 **coordinates**, proven equivalent before the file was removed. It does
  not reproduce `label`, `objects`, `metrics` (`objects`, `automations`, `recordCount90d`),
  `graphRef` or `anchorObject`. All five are derivable from cluster membership and the per-object
  contributions the fragment carries, but no replacement was built and none is promised. If you
  consume one, open an issue describing the use and it will be built against that.
- **The in-memory models behind the three files are deleted, not just their writers, and this
  reaches the programmatic API.** `assembleCouplingArtifacts`, exported from the package root,
  returns a `MapArtifacts` that drops `couplingGraph: CouplingGraph` and
  `manifest: LandscapeManifest` in favour of a single `edges: CouplingGraphEdge[]` — the same
  merged couplings `coupling-graph.json` used to wrap, now handed straight to the fragment builder
  instead. `runMap`'s `MapRunResult`, also exported from the package root, drops the same two
  fields; there is no returned replacement for the manifest, since its coordinates are now resolved
  on demand by `resolveNavigationView` (`src/map/view/resolve.ts`) rather than carried on the
  result. `AssembleInput`, `assembleCouplingArtifacts`'s parameter type, correspondingly drops
  `labelOf`, `couplingProvenance` and `manifestProvenance`, which existed only to build the two
  retired documents.
- **`sf intel map --json` no longer carries `couplingGraph` or `manifest`.** The deletion above
  reaches the command's own `--json` payload, which returned both alongside `fragment` at `0.3.0`
  and now returns `fragment` and the six count fields only. **A script reading
  `.result.couplingGraph` or `.result.manifest` gets `null` rather than an error**, so the
  breakage is silent, and worse than silent. `jq '.result.couplingGraph.edges | length'` prints
  `0` and exits `0`: there is no error to notice, only a plausible number to believe, and what it
  plausibly says is that the org has no couplings at all.
  Read `.result.fragment` instead — the same `CanonicalGraph` written to `graph-fragment.json`,
  present in `--json` since `0.3.0`. The couplings `couplingGraph.edges` carried are its edges
  with `kind == "couples"`, whose `from`/`to` are `obj.`-prefixed node ids and whose `weight`,
  `operations`, `components` and `direction` sit under `attrs`; the per-object figures
  `couplingGraph.nodes` carried are its `contributions` entries for `obj.*` node ids, whose
  `attrs` hold `recordCount90d` and `automationCounts`. There is no replacement for `manifest` in
  `--json` or anywhere else, for the reason given above.
  The node half of that mapping is not one for one, and four differences matter if you are doing
  it yourself. A contribution carries no `layer`, which `CouplingGraphNode` did, so you classify
  the object yourself. It carries no `custom` flag, which `CouplingGraphNode` also did, and
  nothing in the fragment replaces it. Its `automationCounts` has a fourth field,
  `workflowRules`, that `CouplingGraphNode.automationCounts` never had. And there is one entry per
  KNOWN object, which on most orgs is the whole sObject catalog, where `couplingGraph.nodes` held
  only the objects appearing in an edge. `src/report/couplingView.ts` reconciles all four: it
  resolves `layer` with `roleOf`, drops `workflowRules`, does not reproduce `custom`, and
  restricts its nodes to the objects a `couples` edge names. It is exported as `couplingViewOf`
  if you want that done for you.
  Three audiences are affected by this release, not one: anyone reading the written JSON files,
  anyone parsing `sf intel map --json`, and anyone importing this package as a library.
  `sf intel anatomy --json` is deliberately NOT among them — 1.0 retired the `anatomy.json` file,
  not the `AnatomyArtifact` shape, and that payload is byte-identical for identical input.

### Fixed

- **A refused read no longer reports a measured zero.** When `FlowDefinitionView`, `ApexClass` or
  `ApexTrigger` could not be listed, the census recorded `0` and the report rendered
  `Flows analysed: 0 of 0` while `--json` emitted `"flowsListed": 0`. That asserts two false
  things at once: that the org contains none of this kind, and that every one of them was
  analysed — a stronger claim than the bare, merely uninformative `0` the tool produced before
  the census work. The listed count is now optional and left unset on every failure path, so the
  report falls back to the bare figure and the `--json` field is absent rather than zero. Absent
  is not zero, which is the same discipline `coverage.unavailable` already applies one level up.
  The refusal itself still reaches both the terminal and the report's "Not analysed" section,
  carrying the underlying Salesforce error. (#25)
- **`intel map`'s denominator and `intel anatomy`'s census are documented as different
  measurements.** They are different SObjects: the map report counts `FlowDefinitionView` rows,
  `intel anatomy` reports `SELECT COUNT(Id) FROM FlowDefinition`. A user running both commands
  can legitimately see `Flows: 340` from one and `210 of 337` from the other. Neither query
  changed; both definitions now say what they measured and name the other. (#25)

## [0.3.0] — 2026-09-15

Both analysis commands now emit their findings a second time as a **canonical graph fragment**,
in the schema `@cclabsnz/sf-orgviz` also writes, so the two tools describe one org instead of two.
This release is additive: `coupling-graph.json`, `landscape-manifest.json` and `anatomy.json` are
byte-identical to `0.2.0`, pinned by golden tests, and a consumer that does not know about the
fragments is unaffected.

### Added

- **`graph-fragment.json`, written by `sf intel map`** alongside the two existing artifacts. The
  coupling analysis is unchanged — that analysis is the command — but its output is now also
  rendered as a `CanonicalGraph` fragment. The fragment carries no object nodes on purpose:
  `sobject` is a kind `sf-orgviz` owns and the merge refuses a fragment emitting a kind belonging
  to someone else, so `couples` edges point at ids this fragment never declares. It therefore does
  not validate standalone; every such endpoint stays unresolved until an extraction is merged in,
  which is the normal case rather than a defect. (#22)
- **`anatomy-fragment.json`, written by `sf intel anatomy`**, emitting only the three kinds
  `sf-orgintel` owns: `site` (channels of type `site`), `product` (derived, carrying a rule that
  names `buildPrefixRegistry`'s mining) and `ssoConfig`. Personas, change data capture and the
  seven org-wide counts travel as attribute contributions on `profile.*`, `obj.*` and `org.root`
  rather than as new nodes, because those entities belong to `sf-orgviz` or measure the org as a
  whole. Built from the artifact's own assembled fields, so the two files cannot describe
  different products, channels or capability counts for one run. (#23)
- **The seven anatomy bands are now a view spec** — a saved selector plus band order in
  `src/anatomy/view/spec.ts` — proven to reproduce exactly the band membership, emptiness, note
  and caveats that `buildBands` produces from the same artifact. A band whose facts nobody
  collected still reads `not-collected` rather than rendering as empty. No rendering behaviour
  changed. (#23)
- **Every declined integration edge is now counted.** Unattributed edges, `RemoteProxy`
  destinations, edges with no `NamedCredential` hop to resolve a target from, and non-site
  channels each record a scope, reason and detail in `coverage.unavailable` instead of being
  silently dropped. (#23)
- Golden tests pinning `coupling-graph.json`, `landscape-manifest.json` and `anatomy.json` byte
  for byte, with provenance fixed in the fixture so the comparison is not a test of the clock.
  These are the load-bearing evidence that deriving the artifacts alongside a graph lost nothing.
  (#22, #23)

### Changed

- **Objects are classified by `@cclabsnz/sf-core`'s `roleOf`, not by a local copy.** The two
  implementations were the same function, and two implementations of one classification can
  disagree about a real org. The golden artifacts are unchanged, which is the evidence that this
  deleted a copy rather than altered a behaviour. (#22)
- `@cclabsnz/sf-core` raised to `^0.6.0` for the three new graph kinds. The golden anatomy fixture
  is byte-identical across the bump, so it is inert. (#23)
- `capabilities.changeDataCapture` contributions now target the object a change event publishes
  for, not `obj.<change-event-name>`. Both the standard and custom event naming shapes are mapped
  back to the base object. (#23)

### Fixed

- **Anatomy fragment node ids no longer collide.** `ssoConfig` and `site` ids were built from
  issuer and name, which are neither unique nor guaranteed present, and two issuer-less SSO
  configs or two unnamed sites collapsed onto one id — which makes `mergeGraphs` return a null
  graph for the entire merge. Both collectors now thread a stable key
  (`SamlSsoConfig.DeveloperName`, `Site.SiteName`), and a still-colliding pair becomes one node
  with a `coverage.unavailable` entry rather than two nodes sharing an id. (#23)
- **Integration edges resolve to a target that exists.** The fragment targeted
  `namedCredential.<endpoint>`, but `sf-orgviz` writes named credentials as
  `ncred.<DeveloperName>` and the endpoint is frequently a URL. Every such edge could never
  resolve, on every real run. An edge is emitted only where its via chain carries a
  `NamedCredential` hop, whose DeveloperName is the target; the endpoint travels as evidence. (#23)
- **`intel map`'s fragment used the wrong known-object set.** It derived `known` from the merged
  coupling edges rather than the sobject catalog `runMap` already holds, which dropped `touches`
  edges for objects that never formed a coupling pair and knocked `analyzeApex` off its
  SymbolTable branch onto the regex fallback — letting a body that merely mentions an object in
  dynamic SOQL assert a coupling the coupling graph never made. (#22)
- **`couples` edges carry honest provenance.** They were marked `source: 'metadata'`, but they are
  pairwise co-reference inferences plus a direction heuristic, not facts read off a SymbolTable or
  Flow XML. They now carry `source: 'derived'` with the rule `map.coupling.pairwise-co-reference`,
  which is what the schema's validator already required. (#22)
- `automationCounts` contributed three of its four fields; `workflowRules` was computed and then
  dropped. (#22)
- Integration edges sharing from, to and kind are grouped into one edge carrying the union of
  their endpoints, via chains, detections and attributions, instead of one edge per raw
  `IntegrationEdge`. (#23)
- Fragment nodes, edges and contributions sort by codepoint comparison rather than `localeCompare`,
  matching the merge's own ordering. (#22, #23)
- `couplingGraph.ts` is no longer treated by git as a binary file. (#22)

### Security

- `fast-uri` pin raised to `^3.1.6`, clearing four high advisories. (#21)
- A release attaches one CycloneDX SBOM, not two. (#20)

### Deprecated

- **`coupling-graph.json` and `anatomy.json` are deprecated.** They keep their shapes and their
  byte-for-byte guarantee for the whole `0.x` line. `sf-orgintel` 1.0 retires them in favour of
  `graph-fragment.json` and `anatomy-fragment.json`, which carry the same facts in a schema
  shared with `sf-orgviz`. Consumers should move to the fragments during `0.x`.
- **`landscape-manifest.json` is deprecated on different terms.** It is not duplicated by either
  fragment and cannot be: it carries computed layout coordinates, and `CONVERGENCE_SPEC.md` §1.3
  keeps derived analytics out of the canonical graph. At 1.0 its navigation levels become a view
  resolved against the merged graph at render time rather than a stored artifact. A consumer
  reading it for coordinates has no drop-in replacement and should open an issue describing the
  use, so the view can cover it.

## [0.2.0] — 2026-08-25

### Added

- **`sf intel anatomy`** — maps the org one level above coupling: which products live in it, who
  uses it on what licence, what it integrates with, and how people authenticate. Every integration
  edge records how it was *detected* and, separately, how it was *attributed* to a product, so a
  confirmed call with an unknown owner is reported as exactly that. Emits `anatomy.json`. (#7, #8)
- **View A, behind `--html`** — a seven-band layer map answering "what is in this org" in one
  screen, rendered as inline SVG in the existing report shell. Adds no org reads: it renders
  `anatomy.json` and nothing else. Also adds `--branding` and `--prepared-for`, mirroring
  `intel map`. (#10)
- **`coverage.unavailable`** — the structured counterpart to `coverage.notes`. Every collector
  that defers a read or has one refused records a stable scope key, a reason of `deferred` or
  `failed`, and the human detail. View A classifies bands and tiles from that data and never from
  note prose, so rewording a sentence can no longer change what the picture claims. (#10)

### Changed

- **`capabilities.changeDataCapture` now means enabled, not supported**, and the artifact moves to
  `version: 2`. It previously counted every `ChangeEvent` sObject the platform exposes, which is a
  property of Salesforce rather than of the org: 419 on an org with CDC switched off entirely, and
  View A drew it as the largest tile in the Ops band. It now reads
  `PlatformEventChannelMember.SelectedEntity`, covering the standard `ChangeEvents` channel and
  custom channels alike. The version bumped because the key kept its name while the number behind
  it changed by two orders of magnitude. (#12)
- A populated band now declares what it did **not** gather. Previously a band with tiles was
  classified `populated` and stopped consulting `coverage.unavailable`, so ten Site channels drew
  as a complete channel inventory while three of the four channel types had never been attempted.
  Such a band now renders "Partly collected" with the reason. (#10)

### Fixed

- **The report viewer payload can no longer close its own `<script>` element.** It was embedded as
  raw `JSON.stringify` output, which escapes neither `<` nor `/`, so a value containing
  `</script>` would end the element early and hand the remainder to the HTML parser as markup.
  Not reachable in practice, since every payload field is a Salesforce API name, but the reports
  are written to be sent to clients. (#15)
- Coverage rows each carry their own confidence label instead of sharing one. (#4)
- `edges.apexBodies` no longer marks the integration and external bands not-collected when only an
  unrelated namespaced-class count fails. (#10)

### Security

- The org-data guard now scans a pull request's own **title and body**, not just the repository
  and its commit messages. A pull request body is a public page the moment it is opened, and it
  never goes through review first. (#11)
- `js-yaml` override raised past the vulnerable range (GHSA-5p4m-2wfm-xmqj). The override
  permitted the patched version without requiring it, so the lockfile stayed on the vulnerable
  one. (#13)
- `SECURITY.md` rewritten. It was `sf-audit`'s, copied verbatim, and named the wrong package
  throughout. It also no longer overstates provenance: `0.1.0` carries no attestation. (#15)

## [0.1.0] — 2026-08-02

First published version. `sf intel discover`, `sf intel probe` and `sf intel map`: object
discovery, evidence-tier probing, and a cross-object coupling graph built from Active flows and
Apex, with a branded HTML report behind `--html`.

**This release carries no provenance attestation.** It was hand-published before npm trusted
publishing was configured for this package. Every release from `0.2.0` onward carries one
automatically. See [SECURITY.md](SECURITY.md).

[Unreleased]: https://github.com/cclabsnz/sf-orgintel/compare/v3.1.0...HEAD
[3.1.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v3.1.0
[3.0.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v3.0.0
[2.0.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v2.0.0
[1.0.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v1.0.0
[0.3.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v0.3.0
[0.2.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v0.2.0
[0.1.0]: https://github.com/cclabsnz/sf-orgintel/releases/tag/v0.1.0
