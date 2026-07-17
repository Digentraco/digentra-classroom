# Cloudflare API Worker Domain Ownership Map

Status: executable baseline map, 2026-07-12. This document defines the target
package boundaries for the Worker split. It does not claim that the split is
complete or that production evidence has been collected.

## Canonical evidence

- `docs/enterprise-worker-domain-ownership-map.json` is the machine-readable
  ownership manifest and digest authority.
- `scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs` expands
  the manifest against the live TypeScript AST, TypeChecker symbols, runtime
  import graph, route registrations, OpenAPI, side-effect policy, tests, SQL,
  and Worker verifier output.
- `server/enterprise/cloudflareApiWorkerDomainOwnershipContract.test.ts`
  contains 98 ownership and deliberately invalid-fixture cases. The fixture
  loader is hermetic and does not read the ignored Worker report.
- `server/enterprise/cloudflareApiWorkerRequestTraceSetup.test.ts` contains
  four direct tests for the test-only request trace harness: identity and
  argument preservation, metadata minimization, non-target isolation, and
  rejection preservation.
- `server/enterprise/cloudflareApiWorkerRequestTraceContract.test.ts` contains
  eight positive and deliberately tampered HMAC envelope cases for payload,
  run, sequence, schema, signature, and per-run-secret binding.
- `server/enterprise/cloudflareApiWorkerRequestTraceGlobalSetup.test.ts`
  contains three direct and negative cases for post-configuration secret
  creation, private file permissions, normal-mode isolation, and symlink denial.
- `docs/enterprise-worker-request-execution-contract.json` pins the exact
  retained integration-test source, test-only trace harness, executed request
  target set, effective-route coverage, and critical denial-test coverage.
- `work/cloudflare-api-worker-domain-ownership-report.json` is the generated
  full inventory. It includes every expanded route, registrar, runtime source,
  integration test, verifier check, side-effect operation, SQL declaration,
  top-level statement, target split, and package-closing line ledger.

The ownership verifier also recomputes a prerequisite SHA-256 over an explicit
1,778-file input manifest covering the Worker, Cloudflare, server, client,
verifier, OpenAPI, workflow, package/lock, TypeScript/Vitest, and Wrangler
inputs that can affect the proof. It rejects a previously green Worker report
when any covered byte changed after that report was generated. It separately
excludes ignored `server/data` file-state snapshots because they are mutable
runtime output rather than verifier source; a negative fixture proves those
files cannot make identical revisions produce different digests. It separately
enumerates physical Worker runtime files and rejects unreachable files,
symlinks, and duplicate real paths rather than trusting the reachable graph
alone. The complete prerequisite walk also rejects symlinked roots, nested
entries, and fixed inputs instead of silently omitting or following them.
Each direct test must also value-import its identically named runtime module
and contain an executable test case; missing, empty and orphan test files fail.

Narrative counts in this document are a point-in-time view. The generated
report and verifier are authoritative when the source changes.

## Current baseline

| Surface | Verified baseline |
|---|---:|
| `cloudflare/api-worker.ts` verifier-counted lines | 24,678 |
| Current monotonic ratchet | 24,678 |
| Top-level AST statements | 1,256 |
| Reachable runtime sources | 257 |
| Physical direct Worker runtime files | 252 / 0 unreachable / 0 symlinked |
| Closed ESM runtime graph edges | 689 |
| Current cross-package dependency edges | 102 owner pairs / 641 imports |
| Current dependency-DAG debt | 21 owner pairs / 51 imports |
| Direct `cloudflare/api-worker/*.ts` runtime modules | 252 |
| Identically named direct module tests | 252 |
| Worker behavior command test files | 253 exact paths |
| Direct route declarations | 146 |
| Effective routes after bounded static alias expansion | 148 |
| OpenAPI operations matched to real route AST nodes | 138 |
| Explicit Worker-only routes | 10 |
| Direct, unconditional, TypeChecker-resolved registrars | 113 |
| Retained Worker integration tests | 991 |
| Integration test source files | 1 current / recursive package discovery enabled |
| Static integration request targets | 991 exact method + path targets |
| Integration ownership derivation | 987 route-derived / 4 exact source-path + title fallbacks |
| Runtime request execution | 1,003 calls / 991 exact targets / 148 effective routes / 11 critical denial tests |
| Worker verifier checks | 148 |
| Exact verifier-owner bindings | 137 single-owner / 1 aggregate / 10 explicit no-runtime-detail |
| Side-effect policy operations | 97 |
| Top-level SQL declarations | 85 |
| Target packages | 26 |
| Aggregate-current → target package closure edges | 18 |
| Forward target-dependency ports after order optimization | 8 / 2 current imports |
| Cross-domain route target overrides | 11 |
| Cross-domain top-level target splits | 9 statements / 46 bindings |
| Structurally parsed local/workflow ownership-gate locations | 4 |
| Worker-native control proof sets / route-control joins | 11 / 1,003 |
| Focused ownership and trace contract tests | 146 |
| Package-closing state | 0 closed / 25 pending |
| Full repository tests | 690 files / 6,496 tests |
| Unowned surfaces | 0 |
| Overlapping surfaces | 0 |
| Projected final entrypoint | 1,235 lines |

The 1,235-line projection is not a promise based on average slice size. It is
the exact result of subtracting every currently owned AST/registrar line span
once and adding the manifest's bounded replacement lines. The verifier rejects
duplicate owners, missing owners, non-monotonic package closures, or a final
projection above 2,000.
Package identity, `domain`/`platform` classification, canonical target root,
and the complete control floor are additionally sealed by a verifier-owned
policy digest outside the mutable manifest. Target roots must be unique,
non-overlapping, one-level package roots under the matching Worker
`platform/` or `domains/` tree. Refreshing manifest hashes or counters
therefore cannot self-authorize a reclassification, root collapse, control
removal, duplicate, or invented control label.

## Target package shape

Every target root owns these layers where applicable:

```text
<target-root>/
  routes/          HTTP registration and response adapters
  application/     use cases, transaction orchestration, ports
  domain/          policies, invariants, value objects
  persistence/     tenant-scoped SQL and row mapping
  integration/     provider, queue, webhook, and outbox adapters
  tests/           package integration and negative fixtures
  verification/    AST/TypeChecker contract and ownership fixtures
  index.ts          narrow package registration/export surface
```

Platform packages live under `cloudflare/api-worker/platform/`; business
packages live under `cloudflare/api-worker/domains/`. A package may omit a
layer only when the manifest and verifier prove that it owns no corresponding
surface. It may not leave a placeholder, duplicate implementation, or import
back into the monolith.

Every runtime module keeps an identically named, value-importing `*.test.ts`
beside that module. The verifier discovers these direct tests recursively.
Package-wide integration and adversarial cases live under the package's
`tests/` directory; those files are discovered separately and must appear in
the exact Worker behavior-command path inventory before they can count.

## Package evidence map

`Routes` shows current aggregate-module ownership followed by target domain
ownership. `Shell lines` is the current top-level plus nested registrar line
span assigned to the package; P00 is shown separately because its gross span
contains the registrar spans reassigned to domain packages.

| Package | Boundary | Routes current→target | Runtime/direct tests | Shell lines | Integration/verifier | Side effects/SQL |
|---|---|---:|---:|---:|---:|---:|
| P00-edge-composition | fetch/queue entrypoint and package assembly only | 0→0 | 1/0 | 2,528 gross; 306 after registrar removal | 0/7 | 0/0 |
| P01-http-runtime | config, request, response, CORS, host and runtime guards | 0→0 | 8/8 | 67 | 0/10 | 0/0 |
| P02-postgres-tenancy | PostgreSQL transaction and tenant/RLS boundary | 0→0 | 1/1 | 6 | 0/0 | 0/0 |
| P03-identity-authority | verified session, permission and authority primitives | 0→0 | 6/5 | 252 | 0/5 | 0/0 |
| P04-mutation-safety | rate limit, idempotency, signature and replay primitives | 0→0 | 6/6 | 43 | 0/7 | 0/0 |
| P05-audit-observability | audit, operational records and request observation | 2→2 | 3/3 | 208 | 12/2 | 0/2 |
| P06-shared-contracts | dependency-free shared types and ports | 0→0 | 0/0 | 3 | 0/0 | 0/0 |
| D10-identity-access | invitations, RBAC, access review, sessions, Clerk | 15→15 | 27/27 | 1,116 | 97/14 | 14/9 |
| D11-sso-directory | SSO claims/session and IdP directory lifecycle | 11→13 | 15/15 | 1,966 | 82/4 | 11/3 |
| D12-tenant-administration | branding, plan, org units and tenant policies | 7→7 | 9/9 | 1,475 | 56/2 | 7/6 |
| D13-roster-people | roster, classrooms, students and teacher seats | 6→6 | 11/11 | 681 | 47/5 | 6/3 |
| D14-curriculum-templates | curriculum and template lifecycle | 8→9 | 15/15 | 1,337 | 65/8 | 8/6 |
| D15-assignments-assessment | assignments, approvals, rubrics and submissions | 7→8 | 15/15 | 1,283 | 57/9 | 7/6 |
| D16-lms-integration | LMS delivery, sync, retry and readiness | 3→4 | 9/9 | 817 | 24/6 | 3/4 |
| D17-ai-generation | synchronous generation and generated-resource history | 1→2 | 6/4 | 190 | 14/3 | 1/0 |
| D18-ai-governance | policy, budgets, models, credentials and safety evidence | 12→12 | 15/15 | 905 | 70/10 | 4/0 |
| D19-ai-jobs-outbox | jobs, outbox, dispatch and queue consumption | 8→8 | 17/17 | 573 | 53/10 | 3/5 |
| D20-ai-media-webhooks | fal.ai webhook and media lifecycle | 5→5 | 9/9 | 122 | 35/6 | 3/0 |
| D21-data-governance | exports, retention, DSR and report-export creation | 6→6 | 13/13 | 540 | 50/7 | 6/1 |
| D22-compliance-policy | compliance rules, violations and policy readiness | 5→5 | 9/8 | 1,183 | 33/3 | 5/5 |
| D23-launch-implementation | implementation, launch, work orders and district actions | 15→16 | 31/31 | 3,262 | 99/16 | 12/16 |
| D24-customer-success-risk | adoption, renewal, health and risk remediation | 6→7 | 11/11 | 2,427 | 44/5 | 5/7 |
| D25-incident-operations | incident creation, update and incident views | 4→3 | 4/4 | 1,272 | 24/1 | 2/2 |
| D26-reporting-insights | analytics, coverage, progress and usage reporting | 9→4 | 6/6 | 1,867 | 30/3 | 0/10 |
| D27-service-readiness | health, readiness, metrics and operational queues | 19→15 | 8/8 | 485 | 90/3 | 0/0 |
| D28-trust-procurement | procurement and trust evidence | 0→2 | 2/2 | 1,534 | 8/2 | 0/0 |

The exact target dependency edges and required controls for every package live
in the JSON manifest. The graph is acyclic and is rejected if a later edit
introduces a cycle, unknown dependency, missing control, or missing executable
control gate.

## Runtime dependency truth and debt

The closed runtime graph currently expands to 102 cross-package owner-pair
edges representing 641 concrete import edges. Eighty-one owner pairs conform
to the target DAG. The remaining 21 pairs, representing 51 imports, are
explicit migration debt rather than silently permitted coupling:

| Current importer | Disallowed target owner | Imports |
|---|---|---:|
| D10-identity-access | D19-ai-jobs-outbox | 2 |
| D11-sso-directory | D19-ai-jobs-outbox | 1 |
| D13-roster-people | D19-ai-jobs-outbox | 2 |
| D14-curriculum-templates | D15-assignments-assessment | 5 |
| D18-ai-governance | D19-ai-jobs-outbox | 2 |
| D21-data-governance | D13-roster-people | 2 |
| D21-data-governance | D19-ai-jobs-outbox | 5 |
| D22-compliance-policy | D23-launch-implementation | 1 |
| D23-launch-implementation | D19-ai-jobs-outbox | 2 |
| D24-customer-success-risk | D15-assignments-assessment | 1 |
| D24-customer-success-risk | D19-ai-jobs-outbox | 2 |
| D24-customer-success-risk | D23-launch-implementation | 2 |
| D27-service-readiness | D21-data-governance | 1 |
| D28-trust-procurement | D27-service-readiness | 1 |
| P01-http-runtime | D18-ai-governance | 1 |
| P03-identity-authority | P01-http-runtime | 8 |
| P04-mutation-safety | D19-ai-jobs-outbox | 2 |
| P04-mutation-safety | P01-http-runtime | 4 |
| P05-audit-observability | D19-ai-jobs-outbox | 1 |
| P05-audit-observability | P01-http-runtime | 4 |
| P05-audit-observability | P04-mutation-safety | 2 |

The verifier derives this table from resolved local imports and package owners,
checks every pair and count against the manifest, and hashes the complete
allowed/debt classification. A slice may lower the debt by updating runtime,
manifest baseline and digest atomically; it may not hide, miscount, rename, or
increase debt. Final completion requires both debt pairs and debt imports to be
zero.

The package order is dependency-first where the fixed aggregate-evacuation
constraints permit it. Moving the six platform foundations first reduces
later-package target dependencies from 132 owner pairs / 331 current imports
in the prior line-reduction order to eight owner pairs / two current imports:

| Closing owner | Later target dependency | Owner wave | Dependency wave | Current imports |
|---|---|---:|---:|---:|
| D19-ai-jobs-outbox | D18-ai-governance | 8 | 20 | 2 |
| D23-launch-implementation | D22-compliance-policy | 14 | 15 | 0 |
| D23-launch-implementation | D24-customer-success-risk | 14 | 19 | 0 |
| D26-reporting-insights | D14-curriculum-templates | 16 | 17 | 0 |
| D26-reporting-insights | D15-assignments-assessment | 16 | 18 | 0 |
| D26-reporting-insights | D16-lms-integration | 16 | 23 | 0 |
| D26-reporting-insights | D24-customer-success-risk | 16 | 19 | 0 |
| D28-trust-procurement | D11-sso-directory | 21 | 22 | 0 |

If one of these later dependencies is exercised during an earlier closure,
its narrow public port must first exist at the final target path with its own
contract, direct tests, negative fixtures and digest. The earlier package may
depend only on that frozen port; it may not import a later package's internals
or be reopened when that package closes. The forward-pair and current-import
counts are separately ratcheted and a deliberately reordered fixture proves
the regression fails closed.

## Request and side-effect control flow

The package split must preserve this dominance chain. A route may use an
explicitly documented alternative authority branch, but may not skip the
corresponding control.

```mermaid
flowchart LR
  A["Fetch / queue entry"] --> B["P01 request identity, config, host, forbidden-binding, headers and CORS"]
  B --> C{"Authority branch"}
  C -->|"normal route"| D["P03 verified session and permission"]
  C -->|"signed webhook"| E["P04 signature verification"]
  C -->|"health/readiness"| F["D27 config and metrics-token policy"]
  D --> G["P02 transaction, tenant GUC and RLS"]
  E --> H["P04 replay claim before side effects"]
  G --> I["object authorization before protected read/write"]
  I --> J["strict boundary validation"]
  J --> K{"Mutation / AI?"}
  K -->|"mutation"| L["rate limit and idempotency claim"]
  K -->|"AI"| M["AI preflight, resilience, evaluation and teacher-review policy"]
  L --> N["domain use case and tenant-scoped persistence/outbox"]
  M --> N
  H --> N
  N --> O["append-only audit / sealed operational evidence"]
  O --> P["success or fail-closed response"]
  P --> Q["request-id headers and redacted observation"]
```

Dominance requirements for each extracted route/runtime slice:

1. Route registration is a direct, unconditional statement inside one exported,
   synchronous two-parameter registrar, or one of the bounded literal-array
   aliases. Deferred closures, generators, handler factories, alternate Hono
   instances, early/abrupt paths, conditional/hidden calls (including a
   TypeChecker-resolved `app` alias captured inside middleware), aliased or
   computed `eval`/function/CommonJS loaders, immutable-key aliases, unresolved
   computed callable values, descriptor/prototype-reflected constructors,
   duplicate and unresolved registrations fail
   the ownership gate. TypeChecker identity proves every registrar receives the
   immutable `app` symbol returned by `createApiWorkerApp`. Each registrar has
   exactly two arguments; the options object permits only unique identifier
   keys with identifier values, safe shorthand properties, or unevaluated
   method bodies. Spreads, calls, computed/duplicate keys, extra arguments, and
   other eager evaluation fail closed. Composition order and complete argument
   AST hashes are sealed by a verifier-owned SHA-256 policy outside the mutable
   manifest; route statement order has its own digest.
2. Normal enterprise routes resolve server-side session and permission
   authority before tenant data access. Auth bootstrap routes may use the
   approved request-context path; signed webhook routes must verify signatures;
   health/readiness routes use their explicit non-tenant control profile.
3. Tenant GUC/RLS and transaction ownership dominate tenant SQL. Object
   authorization is independently required before protected object reads or
   writes.
4. Strict input validation dominates domain and persistence calls. Invalid
   payloads cannot reach external side effects, provider calls, or SQL writes.
5. Idempotency claim/replay dominates side effects. Signature validation then
   replay claim dominates webhook business work. Conflicting or in-flight keys
   preserve the existing fail-closed response contract.
6. AI policy preflight dominates provider invocation; provider resilience wraps
   the call; safety evaluation, provenance, teacher-review requirements and
   redacted provider metadata are persisted before the response is released.
7. Audit and operational evidence remain in the same transaction/commit
   boundary required by the current behavior. Rollback, provider, queue and
   audit failures may not degrade into an unrecorded success.
8. Every terminal response retains request identity, enterprise headers,
   structured redacted observation, privacy constraints, and controlled error
   shape. Production configuration gaps continue to fail closed.

The master ownership gate proves the complete topology and binds the existing
enterprise gates. It does not replace the per-package behavior verifier. Each
package extraction still requires direct positive tests, denial-path tests,
negative AST/TypeChecker fixtures, and retained integration behavior for the
specific control flow it owns.

## Runtime execution and non-bypass evidence

Static AST ownership and runtime execution are separate proofs. The retained
integration source keeps its canonical imports and `worker.fetch(...)` call
expressions unchanged, so existing semantic-digest and TypeChecker gates remain
authoritative. The normal 253-file behavior command runs with tracing disabled.
In a separate process that runs only the retained Worker integration file,
Only after Vitest has evaluated its pinned configuration, the pinned global
setup creates a random per-run secret in one mode-0600, one-use signer file
inside a fresh private temporary directory and emits one exact, run-bound
verifier authorization record through the parent-captured stdout pipe before
target modules load. Vitest then loads the pinned
`scripts/verify/cloudflare-api-worker/request-trace-test-setup.ts` harness. It
wraps the exact imported Worker objects at runtime and calls their original
`fetch` implementation with the original receiver and arguments. Every record
is bound to a per-run UUID and contiguous sequence, then HMAC-SHA256 signed with
the test-side secret, which is consumed and deleted before target test modules
load. The verifier accepts exactly one schema-exact authorization record bound
to the parent-generated run id; no verifier-key file remains accessible to the
traced child. The secret is never present while `vitest.config.ts` is evaluated
or passed as a child-process environment value, and raw stdout is never
persisted. The configuration, global setup, harness, and
collector HMAC control flow are independently pinned. Persisted trace evidence
contains only SHA-256 hashes of the passed test identity and HTTP method/path
target plus bounded returned statuses. Raw test names, pathnames, query strings,
bodies, headers, cookies, tokens, tenant/user identifiers, response payloads,
errors, and environment bindings are never recorded. Normal and traced test
stdout/stderr are reduced to byte/line counts and SHA-256 digests before either
generated report is written.

The JSON reporter must identify the same test as passed before its trace can
count. A request hidden under a dead branch, an uninvoked closure, a skipped or
failed test, an unsigned/forged/reordered record, a fabricated status, a changed
harness, an unpinned test source, or even one extra/missing call therefore fails
closed. The current proof contains exactly 1,003 executed calls, 991
unique test/method/path targets, all 148 effective routes, and all 11 critical
denial tests. The harness and test-source SHA-256 values, target digest, route
coverage digest, and denial digest are pinned both in the source-controlled
execution contract and in verifier policy.

Eleven Worker-native control proof sets bind authentication, tenant/RLS,
object authorization, idempotency, replay defense, AI governance,
observability, privacy, fail-closed behavior, rate limiting, and sealed
evidence to exact green Worker checks, TypeChecker-resolved runtime exports,
and executed denial tests. Those sets expand to 1,003 route/control joins that
include the owned registrar and handler AST hashes. The broader enterprise
control scripts below are required supplemental evidence; they are not allowed
to stand in for Worker-native proof.

## Enterprise control evidence bindings

These are evidence bindings, not a second ordered release-gate list. The
canonical order remains in `scripts/verify/enterprise-production-readiness.mjs`.
The production-readiness array, its two pinned execution-runner declarations,
and the three named workflow jobs are parsed as AST/YAML structures, must execute the exact command immediately after the
Worker verifier, and cannot be satisfied by comments, disabled steps or token
occurrences, property/spread overrides, `continue-on-error`, workflow/job
`defaults.run` shell overrides, or custom shells.
The readiness builder must expose its exact immutable base-check spread; array
mutation, dead inventories, job-level bypass conditions, altered `needs`, and
missing transitive package-script dependencies are rejected. The protected
deployment job retains its exact manual production condition and dependency
set.
The canonical ownership report is required as validated Cloudflare API Worker
security evidence, a protected-deployment source report, and an uploaded
artifact in both the signed-artifact and protected-deployment jobs.
Signed-artifact local integrity also requires the Worker contract report and
ownership report to carry the same prerequisite digest and independently
affirm identical before/after input snapshots; a green or mid-analysis report
from a different source snapshot cannot substitute for current Worker evidence.
The signed-artifact verifier rehashes the current source tree itself and rejects
both matching-but-stale report pairs and an unavailable current source snapshot.
The public package command first regenerates the prerequisite Worker report,
then runs all 146 focused ownership and trace-harness cases before the live
analyzer. It is therefore independently runnable from a clean checkout and
does not depend on a workflow-only execution order. Ordered enterprise and
protected-deployment chains run the analyzer-only command immediately after
their already-required Worker verifier step, preventing a redundant expensive
Worker pass without weakening the prerequisite binding.

The behavior report also carries only SHA-256 assertion-title identities for
all 3,577 passed Worker behavior cases. Every retained integration case,
including the four request-free Queue fallbacks, must match exactly one passed
identity. Statically enumerable `it.each` and direct `it.concurrent` forms are
expanded into owned cases; unsupported parameterization fails closed. Every
reachable `.ts`, `.tsx`, `.mts`, and `.cts` runtime source requires its
identically named direct test using the same extension.

| Control | Bound executable evidence |
|---|---|
| Authentication | `verify:enterprise-route-auth` |
| Tenant GUC/RLS | `verify:enterprise-database-completion` |
| Object authorization | `verify:enterprise-object-auth` |
| Idempotency | `verify:enterprise-route-side-effect-policy` |
| Replay and webhook signing | `verify:enterprise-webhook-replay`, `verify:enterprise-outbox-webhook-signing` |
| AI governance/resilience | `verify:enterprise-ai-provider-resilience`, `verify:enterprise-ai-worker` |
| Observability and privacy | `verify:enterprise-observability-privacy` |
| Production fail-closed | `verify:enterprise-production-config`, `verify:cloudflare-api-worker` |
| Distributed rate limit | `verify:enterprise-distributed-rate-limit` |
| Sealed security evidence | `verify:enterprise-sast-sarif`, `verify:enterprise-security-baseline` |

## Explicit aggregate-module debt

These routes are physically registered in a current aggregate module but have
a different final package owner. They are not allowed to disappear into the
aggregate package merely because the current filename suggests it.

| Route | Current module owner | Target owner |
|---|---|---|
| `GET /api/enterprise/review-tasks` | D25-incident-operations | D27-service-readiness |
| `GET /api/enterprise/resources/generated` | D26-reporting-insights | D17-ai-generation |
| `GET /api/enterprise/templates/:id/lineage` | D26-reporting-insights | D14-curriculum-templates |
| `GET /api/enterprise/students/:studentId/assignments` | D26-reporting-insights | D15-assignments-assessment |
| `GET /api/enterprise/lms-sync-queue` | D27-service-readiness | D16-lms-integration |
| `GET /api/enterprise/launch-work-orders` | D27-service-readiness | D23-launch-implementation |
| `GET /api/enterprise/reports/renewal-evidence` | D26-reporting-insights | D24-customer-success-risk |
| `GET /api/enterprise/reports/trust-evidence` | D26-reporting-insights | D28-trust-procurement |
| `GET /api/enterprise/security/idp-directory-readiness` | D27-service-readiness | D11-sso-directory |
| `GET /api/enterprise/security/sso-readiness` | D27-service-readiness | D11-sso-directory |
| `GET /api/enterprise/procurement-readiness` | D27-service-readiness | D28-trust-procurement |

Nine top-level destructuring/alias statements also contain bindings for more
than one target package. The manifest enumerates all 46 bindings exactly:

| Current aggregate statement | Required target split |
|---|---|
| roster operations | roster lifecycle → D13; admin notification and implementation checklist → D23 |
| policy/customer-health writes | policy violation lifecycle → D22; health review and customer-success milestone → D24 |
| trust/security readiness reads | IdP/SSO readiness → D11; procurement/trust evidence → D28 |
| operational queues | incident/review-task projections → D27; launch → D23; LMS → D16 |
| AI jobs/media/config reads | budget/model config → D18; jobs/outbox → D19; media → D20 |
| instructional/risk reads | coverage/progress → D26; risk → D24; student assignments → D15; template lineage → D14 |
| generated/usage reads | generated resources → D17; usage → D26 |
| analytics/launch/renewal reads | analytics → D26; launch/implementation → D23; renewal → D24 |
| launch/adoption/policy hardening | launch → D23; adoption/renewal → D24; policy → D22 |

These statements must be split into named package ports before their current
aggregate owner closes. Copying the whole statement into one package is a
verifier failure, not an acceptable temporary simplification.

## Package-closing line ledger

This is 25 package-closing waves, not 25 unsafe big-bang commits. A package may
need several test-first atomic module commits, but its closure is one bounded
domain outcome: routes, application flow, domain policy, persistence,
integrations, tests, verifier, negative fixtures, target splits, and ratchet all
close together. A wave cannot close on a line-count-only extraction. The live
ledger below is regenerated from the ownership analyzer: P06 is closed at
24,514 lines (a seven-line actual shell ratchet from consolidating the helper
and its direct imports into one port); its residual `1 → 1` row is therefore
zero prospective reduction. The remaining 24 rows are pending projections.

| Wave | Package | Owned lines | Replacement lines | Net reduction | Projected entrypoint |
|---:|---|---:|---:|---:|---:|
| 1 | P06-shared-contracts (closed) | 1 | 1 | 0 | 24,514 |
| 2 | P02-postgres-tenancy | 6 | 4 | 2 | 24,512 |
| 3 | P04-mutation-safety | 46 | 4 | 42 | 24,470 |
| 4 | P05-audit-observability | 182 | 4 | 178 | 24,292 |
| 5 | P01-http-runtime | 69 | 4 | 65 | 24,227 |
| 6 | P03-identity-authority | 252 | 4 | 248 | 23,979 |
| 7 | D12-tenant-administration | 1,475 | 8 | 1,467 | 22,512 |
| 8 | D19-ai-jobs-outbox | 573 | 8 | 565 | 21,947 |
| 9 | D10-identity-access | 1,119 | 8 | 1,111 | 20,836 |
| 10 | D25-incident-operations | 1,272 | 8 | 1,264 | 19,572 |
| 11 | D13-roster-people | 681 | 8 | 673 | 18,899 |
| 12 | D21-data-governance | 540 | 8 | 532 | 18,367 |
| 13 | D27-service-readiness | 485 | 8 | 477 | 17,890 |
| 14 | D23-launch-implementation | 3,262 | 8 | 3,254 | 14,636 |
| 15 | D22-compliance-policy | 1,183 | 8 | 1,175 | 13,461 |
| 16 | D26-reporting-insights | 1,867 | 8 | 1,859 | 11,602 |
| 17 | D14-curriculum-templates | 1,337 | 8 | 1,329 | 10,273 |
| 18 | D15-assignments-assessment | 1,283 | 8 | 1,275 | 8,998 |
| 19 | D24-customer-success-risk | 2,427 | 8 | 2,419 | 6,579 |
| 20 | D18-ai-governance | 905 | 8 | 897 | 5,682 |
| 21 | D28-trust-procurement | 1,534 | 8 | 1,526 | 4,156 |
| 22 | D11-sso-directory | 1,849 | 8 | 1,841 | 2,315 |
| 23 | D16-lms-integration | 817 | 8 | 809 | 1,506 |
| 24 | D17-ai-generation | 190 | 8 | 182 | 1,324 |
| 25 | D20-ai-media-webhooks | 123 | 8 | 115 | 1,209 |

The ratchet is lowered to the actual post-extraction line count at each
package-closing wave. The planned projection is an upper-bound check; it never
authorizes raising the live ratchet or padding the entrypoint to match the
projection.

The verifier derives 18 unique aggregate-current → target-owner edges from the
11 route overrides and 46 split bindings. A current aggregate owner must close
before every target package that receives one of its members. This prevents a
later aggregate cleanup from reopening or silently mutating an already closed
package. Platform foundations therefore close first, followed by an
aggregate-safe domain order that minimizes forward target ports and current
imports; the eight remaining forward relationships use the frozen-port rule
above. The operational incident queue remains a D27 cross-domain queue
projection, which removes the otherwise cyclic D25↔D27 closure order while
keeping incident command ownership in D25.

## Monotonic package-closure ledger

All 25 package waves are currently `pending`; none is represented as closed by
the map operation itself. A future package may change to `closed` only with an
exact evidence record containing its final source paths, direct contract-test
paths, TypeChecker-resolved exports, composition imports, and a SHA-256 digest.
The verifier also requires the closed package's current owned shell lines not
to exceed its bounded replacement lines, prevents a closed owner from retaining
an unfrozen forward port, and subtracts only still-pending packages from the
remaining entrypoint projection. An independent hardcoded closed-owner ratchet
prevents a manifest-only state flip from self-authorizing closure.

The eight forward dependencies are likewise explicit contracts. `planned`
records name the final path, exports, and test owner before a wave can rely on
them; `frozen` records additionally require the real final source, direct test,
resolved exports, and exact digest. The target DAG, 21-edge/51-import current
debt ceiling, and eight-port/two-import forward ceiling are verifier policy as
well as manifest evidence, so reclassifying debt or rewriting the baseline in
the same manifest does not make a regression pass.

## Test and verifier redistribution

For each package closure:

1. Move or add the package's direct tests before moving runtime ownership.
   The ownership gate requires the identically named test to value-import its
   runtime module, contain a test case, and have no orphan test/source peer.
2. Use the generated 991-test inventory to relocate all relevant retained
   integration cases into package-owned test files. For 987 cases ownership is
   derived from the exercised request method and route; the remaining four
   queue-consumer cases use the exact source-path/title/owner fallback recorded by the
   manifest. Keep the original case
   active until the relocated case is behavior-equivalent and the digest is
   updated in the same slice.
3. Move relevant Worker verifier checks into the package's `verification/`
   owner. All 148 check names have an exact manifest owner: 137 require exactly
   one matching runtime owner, one is an explicit aggregate, and ten have an
   explicit no-runtime-detail contract. The master verifier must execute or
   import the package verifier; a
   source-token mention is not ownership.
4. Add deliberately invalid fixtures for unowned declarations, duplicate
   owners, hidden registrations, dependency cycles, missing controls, changed
   route targets, TypeChecker alias escapes, missing tests, SQL drift,
   side-effect drift, control-order drift, unsupported runtime loaders, stale
   Worker evidence, dead physical runtime files or symlinks, no-op registrar
   aliases, descriptor/prototype-reflected loaders, trace-HMAC or dead-branch
   execution forgery, duplicate/missing request calls, semantically relabeled
   control proofs, inconsistent green Worker reports, input-digest TOCTOU,
   readiness/workflow default-shell bypass, hidden or miscounted dependency debt, target-DAG
   self-reclassification, forward-port drift, closed-slice evidence gaps,
   digest forgery, and line-budget failure as applicable to the package.
5. Remove the old implementation and old test/verifier owner in the same
   bounded slice. No forwarding copy, duplicate SQL, retained dead type, or
   orphan fixture may remain.

## Package closure acceptance

A package-closing wave is complete only when all of the following are true:

- all owned current surfaces and explicit target splits are resolved;
- route registration, authority, tenant/RLS, object authorization, validation,
  idempotency/replay, AI governance, persistence, audit, response, observation,
  privacy and fail-closed branches retain executable evidence as applicable;
- direct and retained integration tests are green and package-owned;
- static test ownership and runtime trace both prove the package's request
  targets, statuses, critical denial paths, and effective-route coverage;
- the package AST/TypeChecker verifier and negative fixtures are green;
- OpenAPI, side-effect, SQL, runtime graph, test, verifier and digest ownership
  have zero missing or overlapping entries;
- current dependency debt attributable to the closing package is eliminated,
  and any exercised later dependency is consumed only through a tested,
  contract-frozen final-path public port;
- the entrypoint ratchet decreases and never exceeds the live source count;
- focused checks and the canonical full local enterprise chain are green;
- continuity plan, daily change log, ledger index and generated reports are
  synchronized;
- the explicitly requested independent Sol Ultra review has no unresolved
  P0-P3 finding;
- local commits remain atomic and no deploy, push, credential mutation or
  other remote-state change occurs.

Final completion requires the Worker entrypoint to be at most 2,000 lines,
every route/runtime/domain/database responsibility to live in an explicit
package, tests and verifiers to be distributed to those packages, and no
duplicate, compatibility-only, dead, or unowned code to remain. Refactoring
does not convert existing production-dependent `Partial` controls into
`Closed`; only the required live evidence can do that.
