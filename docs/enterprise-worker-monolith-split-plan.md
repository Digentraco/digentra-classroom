# Cloudflare API Worker Monolith Split — End-to-End Execution Plan

> **For agentic workers:** execute this plan slice-by-slice using the Slice
> Protocol in section 6. Every slice is an atomic, reviewable commit sequence.
> Never batch multiple slices into one sequence.

**Goal:** Reduce `cloudflare/api-worker.ts` from a 64k-line monolith to a thin
wiring shell by extracting every remaining PostgreSQL write command, read
model, and shared helper into focused, individually tested modules under
`cloudflare/api-worker/` — without changing any route contract, security
control, or side-effect ordering.

**Architecture:** Strangler-style module extraction inside a single deployed
Worker bundle. Route modules (already extracted, 113 register calls) keep HTTP
guard order; new write-model modules own transaction/RLS/replay semantics; the
entrypoint shrinks to dependency wiring. The contract verifier
(`scripts/verify/cloudflare-api-worker-contract.mjs`) enforces each boundary
and a monotonic line-count ratchet.

**Tech stack:** Hono + Cloudflare Workers, `pg` over Hyperdrive, Vitest with
fake PostgreSQL clients, Node contract verifiers, GitHub Actions CI gates.

**Model workflow:** planning and implementation use the current primary model at
extra-high reasoning. Routine per-slice independent review is not a completion
gate. Before any edit, the implementing model must enumerate the complete
runtime path and acceptance matrix required by Step 0, then close that matrix
directly in the slice. An additional reviewer is used only when the user
explicitly requests one; it is never a substitute for upfront design. Push
occurs only after an explicit user request.

---

## 1. Purpose and scope

In scope:

- Extraction of all remaining PostgreSQL **write commands** (`*InPostgres`)
  from `cloudflare/api-worker.ts` into `*WriteModel.ts` modules.
- Extraction of all remaining PostgreSQL **read models**
  (`read*FromPostgres`) into `*ReadModel.ts` modules.
- Extraction/consolidation of remaining **shared helpers** (session
  authority, idempotency, outbox enqueue, legacy-id mapping) used by the
  moved code.
- Migration of the ~289 route/domain **SQL constants** together with the
  functions that use them (SQL moves with its owner, never separately).
- Verifier boundary checks, behavior-test registration, and a line-count
  **ratchet gate** for the entrypoint.
- Ledger/docs reconciliation for the boundaries created by this plan.

Out of scope (do not touch during this plan):

- Production feature-flag enablement, live Cloudflare/Hyperdrive/Clerk/IdP
  evidence, store promotion, or any remote resource mutation.
- Express origin retirement decisions.
- Refactoring the verifier script itself inside a domain extraction commit.
  `scripts/verify/cloudflare-api-worker-contract.mjs` is now a 23k-line safety
  harness and should be split in a dedicated verifier-maintenance slice only
  after the active write-model slice is green.
- Any strengthening or weakening of security controls (see section 5).

The measured seven-layer remainder, slice estimate, security path, production
authority work, and feature-parallelization rules are consolidated in
`docs/enterprise-end-to-end-roadmap.md`.

## 2. Truth and freshness rules

1. **This document never overrides the verifier.** Route counts, moved-route
   counts, and boundary status come from
   `npm run verify:cloudflare-api-worker` +
   `work/cloudflare-api-worker-contract-report.json`, regenerated at slice
   start.
2. **Line anchors drift.** All line numbers in this plan are anchors as of
   commit `5eaab010` (2026-07-05). Every slice MUST re-locate its functions
   with `rg` before editing. Names are stable; lines are not.
3. If this plan and the codebase disagree, the codebase wins; update this
   plan in the same commit that exposes the disagreement.

## 3. Baseline inventory (2026-07-05, commit `5eaab010`)

| Metric | Value | Source |
| --- | --- | --- |
| `cloudflare/api-worker.ts` lines | 64,054 | `wc -l` |
| Total functions in entrypoint | 1,341 | `rg -c '^(async )?function '` |
| Write commands `*InPostgres` still inline | 97 | `rg -c '^async function \w+InPostgres\('` |
| Read models `read*FromPostgres` still inline | 40 | `rg -c` |
| SQL constants `*Sql` still inline | 289 | `rg -c '^const \w+Sql = '` |
| Route register calls (already modular) | 113 | `rg -c 'registerWorker\w+\(app'` |
| Files under `cloudflare/api-worker/` | 276 | `ls` |
| Existing write-model reference | `districtLaunchUnitActionWriteModel.ts` + `.test.ts` | pattern source |
| Worker behavior tests | 138 files / 1,847 tests, all green | contract report |
| Route migration status | 138 canonical, 138 moved, 0 missing writes | contract report |

The route layer is done. This plan is exclusively about the **command/query
layer and the shell**.

### 3a. Current status (2026-07-12 -- S44bt landed, remaining work domain-rebaselined)

Per section 2 rule 1, the verifier report is the source of truth; this table
is a convenience snapshot refreshed at each wave close, not a replacement for
re-running the verifier. The baseline table above stays untouched as the
fixed reference point for the anchor commit (`5eaab010`) used by the wave
tables in section 10 — those anchors still need a fresh `rg` lookup per
section 2 rule 2 regardless of this table.

| Metric | Value | Source |
| --- | --- | --- |
| `cloudflare/api-worker.ts` lines | 24,676 | `work/cloudflare-api-worker-contract-report.json` line-budget check |
| Total functions in entrypoint | 541 | TypeScript AST declaration audit |
| Top-level type aliases | 235 total / 0 zero-consumer | TypeScript AST + identifier reference-count audit |
| Top-level classes | 0 | TypeScript AST declaration audit after S44b |
| Write commands `*InPostgres` still inline | 0 | `rg -c '^async function \w+InPostgres\('` |
| Read models `read*FromPostgres` still inline | 0 | `rg -c '^async function read\w+FromPostgres\('` |
| SQL constants `*Sql` still inline | 85 | `rg -c '^const \w+Sql = '` |
| Route register calls (already modular) | 113 | `rg -c 'registerWorker\w+\(app'` |
| Files under `cloudflare/api-worker/` | 504 | `find cloudflare/api-worker -maxdepth 1 -type f | wc -l` |
| Worker behavior tests (contract-scoped) | 253 files / 3,577 tests, all green | `work/cloudflare-api-worker-vitest-report.json` |
| Full repo test suite | 690 files / 6,496 tests, all green | `npm test` |
| Route migration status | 138 canonical, 138 moved, 0 missing writes | contract report (unchanged — route layer was already done) |
| `verify:cloudflare-api-worker` checks | 148/148 passing | contract report |
| Remaining ownership baseline | 26 target packages / 25 package-closing waves / projected 1,235-line entrypoint | `work/cloudflare-api-worker-domain-ownership-report.json` |
| Waves closed | Legacy Waves 1–9 plus S43 and S44a-S44bt; remaining work re-baselined by package ownership | this plan + domain map |

Since baseline: entrypoint down 39,378 lines (-61.48%), 800 functions removed,
97 `*InPostgres` commands and all 40 `read*FromPostgres` models extracted, 195 SQL
constants moved with their owners before S40, then 3 session/RBAC SQL constants,
4 API idempotency SQL constants, and the shared operational-record upsert SQL
moved with their authority boundaries. The split now has 35 write-model modules, 9 read-model
modules created (`clerkWebhookWriteModel.ts` through
`riskRemediationWriteModel.ts`, plus `operationalSummaryReadModel.ts`,
`auditReadModel.ts`, `trustReadinessReadModel.ts`, and
`queueReadModel.ts`, `aiGovernanceReadModel.ts`,
`aiJobsMediaReadModel.ts`, `launchAnalyticsReadModel.ts`,
`instructionalReadModel.ts`, and `reportReadModel.ts`) plus the shared
`sessionAuthority.ts`, `idempotency.ts`, and `outboxEnqueue.ts` modules.

### 3a.1 Continuity checkpoint (2026-07-14)

The historical 2026-07-12 snapshot above remains an evidence anchor. Current
execution is instead pinned to freshly regenerated reports: the shell is
**24,514 verifier-counted lines** at an exact **24,514** monotonic ratchet,
`verify:cloudflare-api-worker` passes **151/151**, and the domain-ownership
report records 26 domains, 270 runtime sources, 261 direct module tests, 276
Worker behavior-test files / 3,823 assertions, 148 effective routes, 992
executed request targets, 97 side-effect operations, 85 SQL declarations, and
zero unowned or overlapping surfaces. `P06-shared-contracts` is the first
closed package wave; the projected final shell is 1,209 lines.

Immediately before the `P06-shared-contracts` close, the current local hardening sequence
closed three independently verified regressions without changing route
semantics: SSO lost-response recovery serializes matching bootstrap requests,
preserves one immutable token hash, returns only an AES-GCM-bound five-minute
recovery token after the first transaction commits, and publishes the browser
cookie only after the fresh snapshot succeeds; idempotency prune dry-runs now
hold tenant RLS context inside a read-only repeatable-read transaction; and an
invitation revoke snapshot cannot replace the persisted canonical credential
digest with a masked display preview. Each has focused tests, a combined-source
contract/verifier path, and deliberately invalid mutation fixtures. This is
local evidence only: it does not constitute production credential, IdP, or
Cloudflare deployment evidence.

### 3b. Remaining-work domain rebaseline

The historical slices below remain the evidence trail for work already landed.
They no longer define the granularity of the remaining 24,676-to-2,000 split.
The remaining work is governed by:

- `docs/enterprise-worker-domain-map.md` for the human-reviewed package map,
  control-flow matrix, aggregation debt, and package-closing ledger;
- `docs/enterprise-worker-domain-ownership-map.json` for the canonical
  machine-readable owners and SHA-256 digests;
- `npm run verify:cloudflare-api-worker-domain-ownership` for the AST,
  TypeChecker, runtime graph, route, OpenAPI, test, verifier, side-effect, SQL,
  dependency, control and ratchet gate;
- `work/cloudflare-api-worker-domain-ownership-report.json` for the expanded
  current inventory.

The rebaseline proves 1,256/1,256 top-level statements, 257/257 runtime
sources with 689 closed ESM graph edges, 252/252 direct runtime-module tests,
148/148 effective routes,
138/138 OpenAPI operations, 113/113 direct registrars, 991/991 retained Worker
integration tests (991 exact request targets; 987 route-derived owners and four
exact queue-consumer source-path/title fallbacks), 148/148 exactly mapped Worker verifier checks
(137 single-runtime owners, one explicit aggregate, and ten explicit
no-runtime-detail checks), 97/97 side-effect
operations and 85/85 SQL declarations have exactly one current owner. Eleven
aggregate-module routes have an explicit different target owner, and nine
aggregate top-level statements have all 46 target bindings enumerated. There
are zero unowned or overlapping surfaces. Eighteen aggregate-current → target
closure edges enforce package order, and a prerequisite SHA-256 rejects a
Worker verifier report generated from stale proof inputs. The prerequisite
manifest currently hashes 1,778 Cloudflare, server, client, verifier, OpenAPI,
workflow, package/lock, TypeScript/Vitest, and Wrangler files; physical Worker
runtime discovery independently rejects unreachable files, symlinks, and
duplicate real paths.
The runtime graph also resolves 102 cross-package owner pairs / 641 concrete
imports and seals the 21 disallowed pairs / 51 imports as explicit migration
debt. The dependency-first closure order leaves only eight later-package target
ports and two current imports, down from 132 / 331 in the prior ordering. All
252 direct tests must value-import their identically named module, the 146-case
ownership/trace contract is clean-checkout hermetic, registrar `app` identity and
direct control flow are TypeChecker/AST enforced, registrar calls require two
arguments and a side-effect-free static options grammar, and their argument AST
hashes are pinned outside the mutable manifest. Integration ownership uses
the actual request method/path rather than unrelated URL literals, and canonical
gate wiring is parsed structurally from the readiness AST and workflow YAML.
Package IDs, classifications, and exact control floors are independently pinned
outside the mutable ownership manifest, so a self-authored manifest rebaseline
cannot downgrade an enterprise package or invent a control label.
The test-only runtime trace preserves the original integration-test AST while
proving exactly 1,003 actual fetch calls, 991 unique request targets, all 148
effective routes, and 11 critical denial tests. It runs only the retained Worker
integration file in a separate process. A pinned global setup creates the
per-run secret only after Vitest configuration evaluation, stores one
mode-0600 one-use signer copy for the harness, emits one schema-exact and
run-bound verifier authorization record through the parent-captured stdout
pipe before target modules load, and never passes the secret in the child
environment. No verifier-key file remains readable by traced code. HMAC-SHA256 signs every sequence-bound
record, and the collector accepts only the verifier-returned payload after a
successful signature check. The trace persists only hashes of test identity and
method/path targets plus bounded statuses—never raw paths, test names, bodies,
headers, tokens, tenant/user identity, response payloads, or errors. Eleven Worker-native control
proof sets expand to 1,003 exact route/control joins. Target-DAG/debt limits,
eight forward-port contracts, pending/closed slice evidence, and readiness or
workflow bypasses are separately fail-closed. The ownership analyzer also
rehashes all prerequisite inputs after analysis and emits a non-signable failed
report if any path or byte changed during the run.

The remaining plan is 24 package-closing waves, starting with
`P02-postgres-tenancy` and ending with `D20-ai-media-webhooks`.
`P06-shared-contracts` is closed with its canonical Worker port, direct tests,
cross-runtime ownership contract, four negative fixtures, TypeChecker proof,
composition bindings, and SHA-256 closure evidence. The order is
verified
against every aggregate-current → target-owner edge so no later aggregate
cleanup can reopen an already closed target package, and every exercised later
dependency must first expose its pinned final-path port. The remaining 24 waves
are `pending`; changing one to `closed` requires exact
source, test, export, composition, digest, line-ratchet, and frozen-port
evidence rather than a narrative status change.
A package-closing wave may contain several test-first atomic module commits,
but it cannot close
until its full route/application/domain/persistence/integration/test/verifier
surface and every negative fixture are package-owned. The machine ledger
requires every package closure to lower the entrypoint and projects a final
1,209-line shell. Line-count-only micro-extractions are no longer accepted as
package closure.

## 4. Target architecture

The final directory architecture is the layered platform/domain package tree
in `docs/enterprise-worker-domain-map.md`. The flat module list below records
the current strangler state and historical extraction owners; it is not the
final ownership layout.

```
cloudflare/api-worker.ts            ← wiring shell only (target ≤ 2,000 lines, ratcheted)
cloudflare/api-worker/
  *WriteRoutes.ts / *ReadRoutes.ts  ← HTTP guard order (done, unchanged)
  *WriteModel.ts                    ← NEW: transaction + RLS + replay + audit chain
  *ReadModel.ts                     ← NEW: tenant-scoped read queries + row projection
  *Primitives.ts                    ← validation/projection (done, extended only when a
                                      write model needs a projection that is still inline)
  postgresTransaction.ts            ← shared BEGIN/COMMIT/ROLLBACK (done)
  sessionAuthority.ts               ← LANDED S40 (`286721c3`): session proof, DB authority, RBAC
  idempotency.ts                    ← LANDED S41 (`95c9937d`): claim/replay/restart/complete
  outboxEnqueue.ts                  ← LANDED S42 (`fb93b236`): shared Fal/Clerk enqueue
  operationalRecordPersistence.ts  ← LANDED S44bo (`ca596e7c`): digest, privacy, and shared DB upsert boundary
  templatePublishPrimitives.ts      ← LANDED S44bp (`0ea4da29`): publish input, visibility, and fail-closed request boundary
  templateGovernancePrimitives.ts   ← LANDED S44bq (`5dd56c6c`): governance input, status vocabularies, and fail-closed request boundary
  dataExportCreatePrimitives.ts     ← LANDED S44br (`c88adea2`): export input/types and fail-closed request boundary
  reportExportCreatePrimitives.ts   ← LANDED S44bs (`eb7b611d`): report-export input/types and fail-closed request boundary
  launchWorkOrderUpdatePrimitives.ts ← LANDED S44bt (`9ee3ca39`): launch update contracts, vocabularies, and fail-closed request boundary
  runtimeGuards.ts                  ← LANDED S44a (`b8caf5b3`): host + runtime secret custody guards
  workerErrors.ts                   ← LANDED S44b (`c34ada42`): shared response error identity
  queryPrimitives.ts                ← LANDED S44c (`1ddb70ef`): bounded GET query parsing
  appRateLimit.ts                   ← LANDED S44d (`69311290`): distributed app rate limit
  workerConfig.ts                   ← LANDED S44e (`b15333e2`): bindings + typed config loader
  aiMediaLifecyclePrimitives.ts     ← LANDED S44f (`c3105c4f`): lifecycle body parser/type
  sessionPolicyExceptionPrimitives.ts ← LANDED S44g (`bbebbe26`): approval/status body parsers
  demoSessionPrimitives.ts          ← LANDED S44h (`f6a64c1e`): closed demo-session body parser
  rosterImportIssuePrimitives.ts    ← LANDED S44i (`33a9a2cf`): issue status body parser/types
  lmsSyncRetryPrimitives.ts         ← LANDED S44j (`129dd4a1`): retry integration parser/type
  emptyJsonObjectPrimitives.ts      ← LANDED S44l (`d00b9102`): empty-command parser
  implementationChecklistPrimitives.ts ← LANDED S44m (`a69e3198`): status parser/types/vocabulary
  adminNotificationPrimitives.ts   ← LANDED S44n (`d9ed9db6`): status parser/types/vocabularies
  dataSubjectRequestPrimitives.ts   ← LANDED S44o (`e6cd363f`): DSR status parser/type/vocabulary
  idpDirectoryEventPrimitives.ts    ← LANDED S44p (`0777cedf`): retry event path parser/type
  workspaceModePrimitives.ts        ← LANDED S44q (`5f628a32`): mode parser/helpers/types/vocabulary
  launchInputPrimitives.ts          ← LANDED S44r (`0bb7eba5`): shared safe text + policy parser/type
  launchApprovalWorkOrdersPrimitives.ts ← LANDED S44s (`fb2d955f`): work-order parser/type
  tenantLaunchActivationPrimitives.ts ← LANDED S44t (`17d92955`): activation parser/type
  dataGovernanceHardeningPrimitives.ts ← LANDED S44u (`dc1246ca`): hardening parser/type
  dataRetentionPrimitives.ts         ← LANDED S44v (`0ad5b285`): mode parser/type/vocabulary
  tenantLaunchSignOffPrimitives.ts   ← LANDED S44w (`740c4f0a`): sign-off parser/type
  aiSafetyHardeningPrimitives.ts     ← LANDED S44x (`4b42ceef`): review-note parser/type
  approvalStatusPrimitives.ts        ← LANDED S44y (`02c9efed`): status parser/type/vocabulary
  usageReportQueryPrimitives.ts      ← LANDED S44z (`e3d54fdf`): period query parser/type
  templateUsePrimitives.ts           ← LANDED S44aa (`ecc7c968`): use-context parser/type/vocabulary
  templateVersionPrimitives.ts       ← LANDED S44ab (`f5ec67c2`): version/rollback parsers/helpers/types
  templateAssignmentPrimitives.ts    ← LANDED S44ac (`ab7903ef`): assignment parser/helpers/type
  assignmentRubricPrimitives.ts      ← LANDED S44ae (`b0738137`): rubric parser/helpers/types
  assignmentDeliveryPrimitives.ts    ← LANDED S44ah (`7372fa53`): delivery parser/helpers/type
  assignmentLmsSyncPrimitives.ts     ← LANDED S44ai (`46a579ed`): assignment LMS sync parser/type
  lmsReadinessPrimitives.ts          ← LANDED S44aj (`3a889a4b`): LMS readiness parser/type
  policyViolationStatusPrimitives.ts ← LANDED S44ak (`fc85890f`): policy-violation status parser/type
  policyViolationWorkOrderPrimitives.ts ← LANDED S44al (`e05fafa0`): policy-violation work-order parser/type
  userDeprovisionPrimitives.ts       ← LANDED S44am (`1e118d9d`): user-deprovision parser/type
  launchSlaMonitorPrimitives.ts      ← LANDED S44an (`ddca206b`): launch SLA monitor parser/types
  launchReadinessHardeningPrimitives.ts ← LANDED S44ao (`5e9d79e5`): launch-readiness parser/base type
  accessReviewCreationPrimitives.ts  ← LANDED S44ap (`3601f713`): access-review creation parser/helper/base type
  accessReviewHardeningPrimitives.ts ← LANDED S44aq (`34a6324e`): access-review hardening parser/type
  accessReviewCompletionPrimitives.ts ← LANDED S44ar (`bffca3fe`): access-review completion parser/type
  userRolesPrimitives.ts              ← LANDED S44as (`6a79a3fd`): user-role update parser/type/vocabulary
  rolePermissionsPrimitives.ts        ← LANDED S44at (`8f1afb6f`): role-permission parser/helper/type/vocabulary
  launchWorkOrderSlaReviewPrimitives.ts ← LANDED S44au (`5ad97ee3`): SLA review parser/type
  launchOperationsPolicyPrimitives.ts ← LANDED S44av (`d2e4f082`): operations-policy parser/type
  launchApprovalHardeningPrimitives.ts ← LANDED S44aw (`62740d00`): approval-hardening parser/type
  adoptionReadinessHardeningPrimitives.ts ← LANDED S44ax (`2ed24c44`): adoption-hardening parser/type
  renewalReadinessHardeningPrimitives.ts ← LANDED S44ay (`b57894df`): renewal-hardening parser/type
  districtLaunchUnitActionPrimitives.ts ← LANDED S44az (`4d3a53ea`): district unit action parser/types/vocabulary
  studentIdentityPrimitives.ts          ← LANDED S44ba (`7a3702ca`): student-create parser/type/shared identifier
  classroomIdentityPrimitives.ts        ← LANDED S44bb (`dd524a81`): classroom-create parser/type/shared roster validators
  riskRemediationPlanPrimitives.ts      ← LANDED S44bc (`1d5a82ed`): remediation-plan parser/type
  aiOutboxClaimPrimitives.ts            ← LANDED S44bd (`a805c298`): shared claim/dispatch parser, bounded integer helper, canonical type
  aiOutboxDispatchResultPrimitives.ts   ← LANDED S44be (`6fb40506`): dispatch-result parser/types/secret-safe error validation
  aiOutboxReadQueryPrimitives.ts        ← LANDED S44bf (`5b3585d3`): outbox status/limit query parser and canonical status type
  aiModelConfigWritePrimitives.ts       ← LANDED S44bg (`6fad076e`): model-config create/rollback parsers and canonical input types
  generatedResourceHistoryQueryPrimitives.ts ← LANDED S44bh (`006625bd`): generated-resource history limit query parser
  dataSubjectRequestCreatePrimitives.ts ← LANDED S44bi (`60311224`): DSR create parser and canonical request type/input
  curriculumStandardPrimitives.ts ← LANDED S44bj (`84faf899`): curriculum-standard parser, helpers, subject vocabulary, and canonical input
  procurementStorageServicePrimitives.ts ← LANDED S44bk (`706e4868`): procurement storage evidence/action projections
  assignmentSubmissionPrimitives.ts  ← LANDED S44af (`1c3a6592`): submission parser/helpers/type
  assignmentSubmissionReviewPrimitives.ts ← LANDED S44ag (`7e217365`): review parser/helpers/types
```

Write-model module contract (mirrors `districtLaunchUnitActionWriteModel.ts`):

- Exports a factory `create<Domain>PostgresWriteModel(dependencies)` returning
  the command function(s), OR standalone exported command functions taking an
  explicit dependencies argument — match the reference factory style.
- Owns: its SQL constants, tenant RLS `set_config('app.tenant_id', $1, true)`
  as first statement, row locking, status/temporal invariants, operational
  record + audit appends, digest sealing, rollback semantics via
  `withWorkerPostgresTransaction`.
- Receives via DI (never imports from the entrypoint):
  `workerLegacyIdToUuid`, `authorizeWorkerSessionForRoute` (or narrower
  authority seam), `enqueueFalAiOutboxEvent`, idempotency helpers,
  authorization-error factory, `now()`.
- May import directly: `postgresTransaction`, `requestPrimitives`,
  domain primitives (`clerkWebhookPrimitives`, `webhookEventPrimitives`, …),
  `pg` types.
- The entrypoint imports the module and wires real dependencies; the verifier
  forbids re-embedding the moved fragments.

## 5. Non-negotiable invariants (every slice, every commit)

1. **Behavior-preserving move.** Functions move verbatim; the only permitted
   edits are dependency access (direct reference → injected dependency) and
   import paths. No logic, SQL, error-code, status-code, or ordering changes.
2. **Refactor ≠ security sprint.** Controls stay at the same level — neither
   strengthened nor weakened. If you find a real vulnerability, stop the
   slice, report it, and handle it as a separate security slice.
3. **Route contracts frozen.** `expectedEnterpriseApiRouteCounts` (138/138/0)
   must not change in any slice of this plan.
4. **Every pushed commit is green.** RED test runs happen locally; a pushed
   commit never contains a failing test or a broken verifier.
5. **Atomic slices.** One domain write-model (or read-model group) = one
   slice = the commit trio in section 6. Never mix domains.
6. **Tests move/extend with code in the same slice.** Never split code first.
7. **SQL moves with its owner.** A SQL constant leaves the entrypoint only in
   the slice that moves the function using it; shared SQL stays until its
   last user moves, then moves in that final slice.
8. **No new env vars, no flag changes, no schema changes.**
9. **Fail closed.** Guard order in route modules (`config flag →
   hyperdrive-cache posture → binding → tenant header → body parse → command`)
   is untouched.
10. **Never log or persist spoofable identity headers, connection strings, or
    secret material** — the moved tests must keep asserting redaction.

## 6. Slice Protocol (the repeatable recipe)

Every slice follows exactly these steps. Steps 1–4 are local; commits in
steps 5–7 go to `main` in order.

**Step 0 — Anchor refresh and complete acceptance design.**
```bash
rg -n '^async function <fnName>InPostgres\(' cloudflare/api-worker.ts
rg -n '<domainPrefix>\w*Sql' cloudflare/api-worker.ts
npm run verify:cloudflare-api-worker   # must be green before starting
```

Before writing the RED test, record the complete slice matrix in the active
plan or task plan. It must identify:

- every declaration and type that moves, plus every declaration that stays;
- every import, direct call, callback, alias, collection mutation, return, and
  response sink on the moved path;
- every affected auth/session, tenant GUC/RLS, object-authorization,
  transaction, idempotency, replay, AI-governance, audit, observability,
  privacy, feature-flag, and fail-closed boundary, including an explicit
  `not applicable` reason for categories the path cannot reach;
- the direct behavior tests and retained real Worker integration paths that
  prove both normal and degraded/error behavior;
- the deliberately invalid fixtures required to prove declaration, ownership,
  wiring, control-flow, alias, mutation, return, and consumer failures;
- the exact verifier check/report ownership and expected line-ratchet effect.

Do not start extraction while any applicable category is unresolved. The
matrix is the design input for Steps 1–4, not a checklist reconstructed after
implementation.

**Step 1 — RED: focused write-model test (local only).**
Create `cloudflare/api-worker/<domain>WriteModel.test.ts` importing from the
not-yet-existing `./<domain>WriteModel`. Model it on
`districtLaunchUnitActionWriteModel.test.ts`: fake PostgreSQL client that
records `{ text, values }` per query and returns scripted rows. Run:
```bash
npm run test:unit -- --run cloudflare/api-worker/<domain>WriteModel.test.ts
```
Expected: FAIL (module not found). This proves the boundary is new.

**Step 2 — Extract module.**
Create `cloudflare/api-worker/<domain>WriteModel.ts`; move the functions, their
SQL constants, and domain-local types verbatim; convert entrypoint-internal
references to injected dependencies. In `cloudflare/api-worker.ts`: delete the
moved code, add the import, wire dependencies at the existing call sites.

**Step 3 — GREEN: full local gate set.**
```bash
npm run test:unit -- --run cloudflare/api-worker/<domain>WriteModel.test.ts \
  cloudflare/api-worker/<domain>WriteRoutes.test.ts cloudflare/api-worker.test.ts
npm run verify:cloudflare-api-worker
npm run typecheck
npm run lint -- --max-warnings=0
npm test
npm audit --audit-level=moderate
git diff --check
npm run verify:enterprise-security-baseline
npm run verify:enterprise-documentation-architecture
npm run verify:enterprise-continuity-ledger
```
All green. Verifier changes required for green are part of Step 2's edit set
(section 8).

**Step 4 — Acceptance closure before commit.**
Compare the complete unstaged slice diff against every Step 0 matrix item and
sections 5 and 7. Prove each applicable declaration, consumer, alias/mutation,
return/response sink, enterprise boundary, direct test, retained integration
path, deliberately invalid fixture, verifier/report entry, and ratchet effect.
Close every gap in the same slice, rerun the affected focused checks and the
Step 3 matrix, and preserve the acceptance evidence in the daily record. Do
not commit while any matrix item is open, indirect, or supported only by source
text when TypeScript symbol/AST or executed behavior evidence is available.

**Step 5 — Commit 1 (tests + module):**
```bash
git add cloudflare/api-worker/<domain>WriteModel.ts \
        cloudflare/api-worker/<domain>WriteModel.test.ts
git commit -m "test: add <domain> write model coverage"
```
(The module ships with its test so the commit is green; the entrypoint still
contains the old code at this commit — the module is additive until the next
commit swaps the wiring. This matches the observed repo trio pattern.)

**Step 6 — Commit 2 (the move):**
```bash
git add cloudflare/api-worker.ts scripts/verify/cloudflare-api-worker-contract.mjs
git commit -m "refactor: extract <domain> write model"
```

**Step 7 — Commit 3 (continuity):**
Update the matching
`docs/enterprise-change-log/YYYY/MM/YYYY-MM-DD.md` entry and its index row.
Update `docs/enterprise-security-baseline.md` only when the stable control or
risk contract changes; do not add another long-form daily narrative there.
Keep this plan's current measurement table and concise completion pointer
current without duplicating the daily evidence narrative.
```bash
git commit -m "docs: record <domain> write model boundary"
```
Push the completed sequence only when the user explicitly requests the remote
action.

## 7. Write-model test standard (mandatory per slice)

Every `<domain>WriteModel.test.ts` MUST cover, with a fake recording client:

1. **RLS first:** `set_config('app.tenant_id', …, true)` is the first query
   inside the transaction, with the tenant UUID from `workerLegacyIdToUuid`.
2. **SQL order:** the exact statement sequence (insert → status update →
   outbox → audit …) matches the pre-move order; assert on recorded
   `{ text, values }`.
3. **Authorization seam:** the injected authority/permission check is invoked
   with the expected permission string **before** any mutating statement
   (where the command performs authorization).
4. **Rollback per failure point:** for each mutating statement, a scripted
   failure produces ROLLBACK + the module's redacted error code; nothing after
   the failure point executes.
5. **Cross-tenant rejection:** rows returned with a foreign tenant key raise
   the domain's 403/404 authorization error.
6. **Replay/idempotency:** where the command has a replay path (webhooks,
   idempotency keys), test both replayed short-circuit and non-replayed flow.
7. **Secret rejection:** where payloads persist, secret-field payloads raise
   before any write (reuse the primitives' negative fixtures).
8. **Temporal/status invariants:** where the domain has them (processed vs
   received, completed vs due, …).
9. **No leakage:** thrown errors never contain the connection string or raw
   header/payload secret material.
10. **Committed-transaction semantics:** honor
    `WorkerPostgresCommittedTransactionError` replay behavior where the
    command commits before post-commit work.

Route-module tests stay mock-based and unchanged (they already prove guard
order). `cloudflare/api-worker.test.ts` integration tests stay untouched and
must remain green — they are the regression net proving the wiring.

## 8. Verifier update protocol (per slice)

In `scripts/verify/cloudflare-api-worker-contract.mjs`:

1. Add path constants for `<domain>WriteModel.ts` and its test (follow
   `apiWorkerDistrictLaunchUnitActionWriteModelPath`, line ~418).
2. Add a boundary check function (follow the
   `districtLaunchUnitActionWriteModel` wiring at lines ~6266/6434/6603/6766):
   - module source must export the moved function names;
   - entrypoint must import the module;
   - entrypoint must NOT re-embed the moved fragments (function signatures and
     SQL constant declarations);
   - route-inventory scan input includes `[apiWorkerSource, moduleSource]`
     joined, so rate-limit/function-presence checks keep passing.
3. Move the affected names out of entrypoint-scoped `requiredWorkerFragments`
   (line ~5701) into the module's required-fragment list. Keep the
   rate-limited-function group lists (e.g.
   `enterpriseLaunchApprovalWriteRateLimitedFunctions`, line ~5649) pointing at
   names that are still resolvable in the joined source.
4. Register `<domain>WriteModel.test.ts` in the behavior test command list
   (the `behaviorReport` file set).
5. Do NOT touch `expectedEnterpriseApiRouteCounts`.

## 9. Documentation protocol (per slice)

- `docs/enterprise-change-log/YYYY/MM/YYYY-MM-DD.md`: one dated entry with the
  commit hash, what moved, what intentionally stayed, verification numbers,
  review findings/closure, and the local-versus-live evidence boundary.
- `docs/enterprise-change-log/README.md`: update the date row's exact entry
  count and unique commit references.
- `docs/enterprise-hardening-ledger.md`: current rules/blockers only; never add
  dated history back to this canonical ledger.
- `docs/enterprise-security-baseline.md`: update only when a stable control,
  release gate, or risk status changes. Historical completion rows are frozen
  compatibility evidence.
- Run `npm run verify:enterprise-documentation-architecture` and
  `npm run verify:enterprise-continuity-ledger` after documentation changes.
- No OpenAPI regeneration needed (routes unchanged); if any route file is
  touched beyond wiring, run `npm run contract:enterprise-api` and commit the
  diff or prove there is none.

## 10. Wave roadmap

Anchors are commit-`5eaab010` line numbers; refresh per section 2. Function
counts per module are the slice scope; SQL constants and domain-local helper
types move with them.

### Wave 1 — Agreed starters (AI/webhook core)

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S1 | `clerkWebhookWriteModel.ts` | `insertClerkWebhookEvent` (54429), `updateClerkWebhookEventStatus` (54502), `processClerkWebhookInPostgres` (54526) |
| S2 | `aiOutboxWriteModel.ts` | `claimAiOutboxEventsInPostgres` (60032), `recordAiOutboxDispatchResultInPostgres` (60078), `retryAiOutboxEventInPostgres` (60137), `recordAiOutboxDispatchResultFromQueueInPostgres` (60186) |
| S3 | `aiJobSubmissionWriteModel.ts` | `submitAiGenerationJobToPostgres` (58975) |

### Wave 2 — AI generation, media, provider config

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S4 | `falWebhookWriteModel.ts` | `processFalAiWebhookInPostgres` (54729) + its private job readers `readFalAiJobByExternalRequestId` (54605), `readFalAiJobById` (54624) |
| S5 | `generateResourceWriteModel.ts` | `initializeGenerateResourceInPostgres` (59185), `completeGenerateResourceInPostgres` (59459), `generateResourceInPostgres` (59572) |
| S6 | `aiMediaLifecycleWriteModel.ts` | `mutateAiMediaAssetLifecycleInPostgres` (59881) |
| S7 | `aiProviderConfigWriteModel.ts` | `upsertAiModelConfigInPostgres` (60864), `rollbackAiModelConfigPolicyInPostgres` (60932), `upsertAiProviderCredentialInPostgres` (61044) |
| S8 | `aiSafetyHardeningWriteModel.ts` | `hardenAiSafetyReadinessInPostgres` (58503) |

### Wave 3 — Identity & access

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S9 | `ssoSessionWriteModel.ts` | `createEnterpriseSsoSessionInPostgres` (42554) |
| S10 | `invitationWriteModel.ts` | `createEnterpriseInvitationInPostgres` (42912), `acceptEnterpriseInvitationInPostgres` (43140), `revokeEnterpriseInvitationInPostgres` (43882) |
| S11 | `rosterIdentityWriteModel.ts` | `createTeacherSeatInPostgres` (43459), `createClassroomInPostgres` (43604), `createStudentInPostgres` (43713) |
| S12 | `accessReviewWriteModel.ts` | `createAccessReviewInPostgres` (43985), `completeAccessReviewInPostgres` (44032), `hardenAccessReviewReadinessInPostgres` (44100) |
| S13 | `userAccessControlWriteModel.ts` | `updateUserRolesInPostgres` (44470), `deprovisionEnterpriseUserInPostgres` (44586), `updateRolePermissionsInPostgres` (44775), `revokeEnterpriseSessionInPostgres` (39059) |
| S14 | `sessionPolicyExceptionWriteModel.ts` | `createSessionPolicyExceptionApprovalInPostgres` (49501), `updateSessionPolicyExceptionStatusInPostgres` (49645) |
| S15 | `ssoGovernanceWriteModel.ts` | `upsertSsoClaimMappingInPostgres` (56259), `hardenSsoReadinessInPostgres` (56478), `evaluateSsoClaimsInPostgres` (56753), `updateSsoConfigurationInPostgres` (57309) |

### Wave 4 — Templates, assignments, approvals

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S16 | `templateWriteModel.ts` | `publishTemplateFromApprovalInPostgres` (22795), `updateTemplateGovernanceInPostgres` (22941), `recordTemplateUseInPostgres` (23057), `createTemplateVersionInPostgres` (23761), `rollbackTemplateVersionInPostgres` (23938) |
| S17 | `assignmentWriteModel.ts` | `createAssignmentInPostgres` (23159), `createTemplateAssignmentInPostgres` (23389), `upsertAssignmentRubricInPostgres` (34530) |
| S18 | `submissionWriteModel.ts` | `createAssignmentSubmissionInPostgres` (35994), `reviewAssignmentSubmissionInPostgres` (36170), `updateAssignmentDeliveryInPostgres` (36331) |
| S19 | `lmsSyncWriteModel.ts` | `syncAssignmentToLmsInPostgres` (36672), `retryLmsSyncRunInPostgres` (36840), `hardenLmsReadinessInPostgres` (37567) |
| S20 | `approvalsWriteModel.ts` | `createApprovalSubmissionInPostgres` (49939), `updateApprovalStatusInPostgres` (50077) |
| S21 | `curriculumWriteModel.ts` | `createCurriculumStandardInPostgres` (49309), `updateCurriculumStandardInPostgres` (49394) |

### Wave 5 — Roster operations & IdP directory

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S22 | `rosterOperationsWriteModel.ts` | `updateRosterImportIssueStatusInPostgres` (39155), `upsertRosterSyncJobInPostgres` (39240), `runRosterSyncJobInPostgres` (39326), `runRosterImportInPostgres` (39822), `updateAdminNotificationStatusInPostgres` (40028), `updateImplementationChecklistItemInPostgres` (40112) |
| S23 | `idpDirectoryWriteModel.ts` | `runIdpDirectorySyncInPostgres` (17987), `upsertIdpDirectorySyncJobInPostgres` (18037), `runIdpDirectorySyncJobInPostgres` (18149), `runIdpDirectoryWebhookInPostgres` (18319), `runIdpDirectoryEventRetryInPostgres` (18582), `hardenIdpDirectoryReadinessInPostgres` (58623) |

### Wave 6 — Data governance

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S24 | `dataGovernanceWriteModel.ts` | `createDataRetentionRunInPostgres` (40196), `createDataExportInPostgres` (40296), `createReportExportInPostgres` (40390), `createDataSubjectRequestInPostgres` (40488), `updateDataSubjectRequestStatusInPostgres` (40566), `hardenDataGovernanceReadinessInPostgres` (40654) |

### Wave 7 — Tenant admin, launch, compliance

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S25 | `tenantSettingsWriteModel.ts` | `updateTenantPlanInPostgres` (56854), `createOrganizationUnitInPostgres` (57021), `updateOrganizationUnitInPostgres` (57118), `updateTenantSecurityPolicyInPostgres` (57230), `updateSchoolBrandingInPostgres` (57382), `updateWorkspaceModeInPostgres` (57446), `updateTenantExportPolicyInPostgres` (57541), `updateLaunchOperationsPolicyInPostgres` (57609) |
| S26 | `launchWorkOrderWriteModel.ts` | `updateLaunchWorkOrderInPostgres` (55691), `reviewLaunchWorkOrderSlaInPostgres` (57676), `runLaunchSlaMonitorInPostgres` (57829) |
| S27a | `launchReadinessWriteModel.ts` | `hardenLaunchReadinessInPostgres` (46427), `hardenLaunchApprovalInPostgres` (47290), `hardenAdoptionReadinessInPostgres` (47469) |
| S27b | `launchReadinessWriteModel.ts` | `hardenRenewalReadinessInPostgres` (48117), `hardenPolicyReadinessInPostgres` (48293), `createLaunchApprovalWorkOrdersInPostgres` (48625), `activateTenantLaunchInPostgres` (48868), `signOffTenantLaunchInPostgres` (49071) |
| S28 | `customerComplianceWriteModel.ts` | `reviewTenantHealthInPostgres` (45490), `updateCustomerSuccessMilestoneInPostgres` (45592), `updateCompliancePolicyRuleInPostgres` (45761), `updatePolicyViolationStatusInPostgres` (45871), `createPolicyViolationWorkOrdersInPostgres` (45967) |
| S29 | `incidentWriteModel.ts` | `createEnterpriseIncidentInPostgres` (58086), `updateEnterpriseIncidentInPostgres` (58245) |
| S30 | `riskRemediationWriteModel.ts` | `createRiskRemediationPlanInPostgres` (51285) |

Large slices (S25, S27) may be split into two commit-trios at the
implementer's discretion, but never across domains.

### Wave 8 — Read models (40 functions → grouped by consuming ReadRoutes)

| Slice | Module | Functions (anchor) |
| --- | --- | --- |
| S31 (landed `859f598`) | `operationalSummaryReadModel.ts` | `readServiceHealthSummaryFromPostgres` (54932), `readContinuitySummaryFromPostgres` (54976), `readSupportSlaSummaryFromPostgres` (55028), `readAccessibilitySummaryFromPostgres` (55070), `readLegalPrivacySummaryFromPostgres` (55114) |
| S32 (landed `b0909bb`) | `auditReadModel.ts` | `readAuditLogFromPostgres` (55158), `readAuditLogIntegrityFromPostgres` (55195) |
| S33 (landed `76feef`) | `trustReadinessReadModel.ts` | `readProcurementReadinessFromPostgres` (55232), `readSsoReadinessFromPostgres` (55364), `readIdpDirectoryReadinessFromPostgres` (55421), `readTrustEvidenceFromPostgres` (55465) |
| S34 (landed `a6a4a0`) | `queueReadModel.ts` | `readLmsSyncQueueFromPostgres` (55597), `readLaunchWorkOrderQueueFromPostgres` (55640), `readEnterpriseIncidentQueueFromPostgres` (58039), `readReviewTaskQueueFromPostgres` (58417) |
| S35 (landed `7b0ba70`) | `aiGovernanceReadModel.ts` | `readAiSafetyEvaluationSummaryFromPostgres` (58461), `readAiEvaluationRegressionReportFromPostgres` (58771), `readAiPolicyDecisionsFromPostgres` (58813), `readAiProviderCredentialsFromPostgres` (58858), `readAiOperationsEvidenceFromPostgres` (58906), `readAiProviderObservabilityFromPostgres` (61190) |
| S36 (landed `9130116`) | `aiJobsMediaReadModel.ts` | `readAiGenerationJobsFromPostgres` (59695), `readAiGenerationJobFromPostgres` (59738), `readAiMediaAssetsFromPostgres` (59785), `readAiMediaAssetForAccessFromPostgres` (59828), `readAiOutboxEventsFromPostgres` (59988), `readAiBudgetFromPostgres` (60772), `readAiModelConfigsFromPostgres` (60819) |
| S37 (landed `3363dbf`) | `launchAnalyticsReadModel.ts` | `readAnalyticsFromPostgres` (60229), `readImplementationReadinessFromPostgres` (60272), `readLaunchEvidenceFromPostgres` (60312), `readDistrictLaunchConsoleFromPostgres` (60405), `readRenewalEvidenceFromPostgres` (60488) |
| S38 (landed `a07c2ac`) | `instructionalReadModel.ts` | `readCurriculumCoverageFromPostgres` (51158), `readRiskRegisterFromPostgres` (51218), `readProgressAnalyticsFromPostgres` (51423), `readStudentAssignmentsFromPostgres` (51490), `readTemplateLineageFromPostgres` (51587) |
| S39 (landed `e736625`) | `reportReadModel.ts` | `readGeneratedResourcesFromPostgres` (60648), `readUsageReportFromPostgres` (60691) |

Read-model tests: same fake-client standard, minus mutation/rollback cases;
mandatory cases are tenant scoping, cross-tenant row rejection, projection
correctness, connection-string redaction, and read-audit failure behavior
where the read appends audit evidence.

### Wave 9 — Shared helper consolidation

Only after all consumers are modular (helpers move last so DI seams are
proven):

| Slice | Module | Contents |
| --- | --- | --- |
| S40 (landed `286721c`) | `sessionAuthority.ts` | `requiredWorkerSessionProof`, `authorizeWorkerSessionForRoute`, `authorizeWorkerSessionForAnyRoute` + their SQL |
| S41 (landed `95c9937`, hardened `feafe69`) | `idempotency.ts` | `claimWorkerIdempotencyKey`, `completeWorkerIdempotencyKey`, `workerEnterpriseRequestHash`, `workerIdempotencyKeyFromRequest` |
| S42 (landed `fb93b23`) | `outboxEnqueue.ts` | `enqueueFalAiOutboxEvent` + SQL; reuses `assertNoOutboxSecretFields` and `workerLegacyIdToUuid` from their existing primitive modules rather than duplicating them |

After Wave 9, write models may switch from DI of these helpers to direct
module imports **in a dedicated slice** (S43), updating verifier fragments
accordingly — still behavior-preserving.

S43 landed in `cdca0e54` after reviewing that option. Direct imports were not
forced because session authority and idempotency remain runtime-configured
through Worker-owned error/rate-limit/time dependencies; duplicating their
factories inside write models would weaken the single wiring boundary. Instead,
S43 removed 22 zero-consumer type aliases whose canonical definitions already
live in the extracted write-model/primitive modules. The new
`cloudflare-api-worker-shell-dead-type-boundary` requires those canonical
definitions and prevents duplicate aliases from returning to the shell.

### Wave 10 — Shell reduction, ratchet finalization, ledger reconciliation

- S44: sweep remaining inline helpers/types that now have zero entrypoint
  consumers; entrypoint becomes imports + config + middleware + register
  calls + queue consumer wiring.
- S45: set the final line budget (target ≤ 2,000; if wiring alone exceeds it,
  record the measured floor and set the ratchet to that floor + 5%), update
  `AGENTS.md` bundle-budget wording to match reality.
- S46: hardening-ledger batch entry summarizing Waves 1–10 with commit ranges;
  security-baseline checkpoint row; regenerate
  `work/cloudflare-api-worker-contract-report.json` and reference by digest.

S44 is intentionally decomposed into reviewable sub-slices because the shell's
remaining 708 functions all have live consumers. S44a (`b8caf5b3`) moved the
pure production host allowlist and forbidden runtime-binding custody guards to
`runtimeGuards.ts`. Request and queue call sites are unchanged. Its dedicated
test covers empty production allowlists, explicit-port host matching, all 11
forbidden server-custody bindings, and allowed scoped Worker secrets. The
verifier includes the module in the combined Worker security source, prevents
the definitions from returning to the shell, and registers the behavior test.
S44b (`c34ada42`) then moved the two shared response error classes into
`workerErrors.ts`, preserving one constructor identity for all existing
`instanceof` checks. The general bounded status union remains
400/401/403/404/409/429/503, while the separate idempotency error remains 423;
the shell now has zero top-level class declarations.
S44c (`1ddb70ef`) moved the shared bounded text/integer query parsers plus AI
operations evidence filters and AI job/media limit/expiry readers into
`queryPrimitives.ts`. Four remaining shell consumers import the same bounded
integer parser, while evidence enum sets/types now stay with the parser module.
No route registration, auth order, SQL, tenant/RLS, or response envelope moved.
S44d (`69311290`) moved the distributed PostgreSQL app-rate-limit SQL, scope
sanitization/hashing, window calculation, and 429/503 decisions into
`appRateLimit.ts`. The module accepts a query-only client and cannot own
connection or transaction lifecycle. Session authority still invokes it only
after database authority and RBAC authorization.
S44e (`b15333e2`) mechanically moved `ApiWorkerBindings`, `ApiWorkerVariables`,
`ApiWorkerConfig`, the Hyperdrive binding type, security policy fallback, and
`loadConfig` into `workerConfig.ts`. A source-to-source diff proved the 358-line
type block and 576-line loader stayed byte-equivalent apart from `export`
keywords. The verifier also requires all 139 feature-flag bindings and 139
typed config mappings.
S44f (`c3105c4f`) established the domain request-parser pattern by moving the
AI media lifecycle JSON parser and its input type into
`aiMediaLifecyclePrimitives.ts`. The write model now type-imports the single
canonical input owner; content-length/type, JSON/object shape, unknown-key, and
reason bounds remain unchanged and are covered by dedicated negative tests.
S44g (`bbebbe26`) moved the two session-policy exception approval/status body
parsers into `sessionPolicyExceptionPrimitives.ts`. The approval-status union
and request input types now have one parser-boundary owner, while the write
model imports and re-exports that status type without runtime coupling. Route
registration, authority/RLS order, transactions, SQL, and response ownership
remain unchanged.
S44h (`f6a64c1e`) moved the demo-session body parser, input type, and safe-text
pattern into `demoSessionPrimitives.ts`. The route still validates only after
its configuration/cache preconditions and still returns
`demo_session_creation_disabled`; extraction did not enable session minting or
introduce tenant/header fallbacks.
S44i (`33a9a2cf`) moved roster-import issue status parsing and its writable
status/input types into `rosterImportIssuePrimitives.ts`. The roster operations
write model now consumes and re-exports those types through a type-only
boundary, removing duplicate ownership without moving SQL, transactions, RLS,
or route authorization.
S44j (`129dd4a1`) moved optional LMS retry integration selection and its input
type into `lmsSyncRetryPrimitives.ts`; `lmsSyncWriteModel.ts` now consumes and
re-exports the canonical input type. The existing 29,800 ratchet remains valid
because the 29,746-line shell stayed in the same hundred-line band.

Candidate review for S44j also found that `emptyJsonObjectInputFromRequest`
rejects a declared `Content-Length > 1024` but currently returns success after
reading an actual body longer than 1,024 characters. That behavior was not
changed or extracted in S44j. It requires a separate test-first security fix
before the empty-object parser becomes a refactor candidate.
S44k (`6416f583`) closed that local code defect before extraction: an integrated
policy-violation acknowledgement test proved the oversized body previously
fell through to PostgreSQL and returned 503, then the parser was changed to
return 400 before blank-body handling or client creation. The dedicated
`cloudflare-api-worker-empty-json-object-body-limit` gate locks both the actual
body limit and guard order. Parser extraction remains a separate later slice.
S44l (`d00b9102`) then moved the corrected parser into
`emptyJsonObjectPrimitives.ts`. Four route adapters still share the same
function; the S44k integrated regression and body-limit gate remain active,
while a new ownership gate and 5 direct parser tests prevent shell return or
behavior drift.
S44m (`a69e3198`) moved implementation-checklist status parsing, its request
input/status types, and the read-only status vocabulary into
`implementationChecklistPrimitives.ts`. The shell still uses the same
vocabulary for operational payload projection, while
`rosterOperationsWriteModel.ts` preserves its public type exports through
type-only re-exports and `launchReadinessWriteModel.ts` consumes the canonical
status type. The route adapter, SQL, transaction/RLS, authorization order, and
response behavior did not move.
S44n (`d9ed9db6`) moved admin-notification status parsing, the full status
vocabulary, writable status subset, and request/status types into
`adminNotificationPrimitives.ts`. The shell retains only the full vocabulary
needed for operational payload projection. Roster and template write models
preserve their existing public type exports through type-only re-exports;
customer compliance, incident, and risk-remediation write models now use the
same canonical status union through type-only imports. The route adapter keeps
its intentionally generic `unknown` boundary, and SQL, transactions/RLS,
authorization order, and response behavior did not move.
S44o (`e6cd363f`) moved data-subject-request status parsing, its status/input
types, and the read-only status vocabulary into
`dataSubjectRequestPrimitives.ts`. `dataGovernanceWriteModel.ts` now consumes
the same set for operational payload validation and preserves its public types
through type-only re-exports. The shared shell `rowStatus` helper now accepts a
`ReadonlySet`, matching its actual `.has()`-only behavior. Snapshot read-model
types remain owned by the frontend enterprise contract; SQL, transactions/RLS,
authorization order, and response behavior did not move.
S44p (`0777cedf`) moved IdP directory retry-event path parsing and
`WorkerRetryIdpDirectoryEventInput` into `idpDirectoryEventPrimitives.ts`.
The parser's name now reflects that it consumes an event-id path param rather
than a request body. It preserves trimming, the shared 1-160 character path
pattern, the `idp_event_` namespace, and 400 fail-closed behavior. The IdP
write model preserves its public type through a type-only re-export; webhook,
replay, authorization, transaction/RLS, and response behavior did not move.
S44q (`5f628a32`) moved workspace-mode request parsing, required/optional value
normalizers, the read-only vocabulary, and mode/input types into
`workspaceModePrimitives.ts`. The shell imports the three runtime functions and
continues injecting both value normalizers into `tenantSettingsWriteModel.ts`;
that model preserves its public types through type-only re-exports. Snapshot
mode types remain under the frontend enterprise contract. Tenant/session
authority, transaction/RLS, audit, and response behavior did not move.
S44r (`0bb7eba5`) moved the shared launch/policy safe-text validator,
policy-readiness hardening parser, and request type into
`launchInputPrimitives.ts`. The canonical `launchInputSafeText` name replaces
the obsolete work-order-specific helper name while all 13 remaining shell
consumers retain the same nullish, trim, length, and control-character
semantics. `launchReadinessWriteModel.ts` now type-imports the request shape;
authorization, transaction/RLS, audit, and response behavior did not move.
S44s (`fb2d955f`) moved launch-approval work-order request parsing and its input
type into `launchApprovalWorkOrdersPrimitives.ts`, consuming the canonical
`launchInputSafeText` helper. The shared helper's remaining shell consumer count
is now 12 and both verifier gates track the ownership transfer. The launch
readiness write model type-imports the request shape; authorization,
transaction/RLS, audit, and response behavior did not move.
S44t (`17d92955`) moved tenant launch activation request parsing and
`WorkerTenantLaunchActivationInput` into
`tenantLaunchActivationPrimitives.ts`. The parser preserves the exact 2,048
character declared/actual body limits, optional JSON content-type handling,
empty-body semantics, exact-key allowlist, and optional boolean output. The
launch readiness write model now type-imports the canonical shape; the
activation route, authorization and quota order, transaction/RLS, launch-gate
evidence, audit, snapshot hydration, and response behavior did not move.
S44u (`dc1246ca`) moved data-governance hardening request parsing and
`WorkerDataGovernanceHardeningInput` into
`dataGovernanceHardeningPrimitives.ts`. The primitive type-imports the
canonical data-subject-request status union and keeps the existing
`assertNoOutboxSecretFields` guard. `dataGovernanceWriteModel.ts` preserves its
public type export through a type-only import/re-export. Authorization,
transaction/RLS, operational-record sealing, audit, snapshot hydration, and
response behavior did not move.
S44v (`0ad5b285`) moved data-retention mode vocabulary, request parsing,
`DataRetentionMode`, and `WorkerDataRetentionRunInput` into
`dataRetentionPrimitives.ts`. `dataGovernanceWriteModel.ts` preserves both
public types through type-only imports/re-exports, while the parser keeps the
existing `assertNoOutboxSecretFields` guard. Authorization, legal-hold policy,
cleanup SQL, transaction/RLS, audit, operational records, and response behavior
did not move.
S44w (`740c4f0a`) moved tenant launch sign-off request parsing and
`WorkerTenantLaunchSignOffInput` into
`tenantLaunchSignOffPrimitives.ts`, consuming the canonical
`launchInputSafeText` helper. The shell retains a type-only import for audit
metadata and the launch readiness write model type-imports the same shape. The
shared helper's remaining shell consumer count is now 11. Sign-off gate policy,
authorization/quota order, transaction/RLS, customer-success persistence,
audit, snapshot hydration, and response behavior did not move.
S44x (`4b42ceef`) moved AI safety hardening request parsing,
`aiSafetyHardeningReviewNote`, and `WorkerAiSafetyHardeningInput` into
`aiSafetyHardeningPrimitives.ts`. The parser keeps its exact 2,048-character
declared/actual body limits, JSON and exact-key checks, 800-character and
control-character note policy, and `assertNoOutboxSecretFields` defense. The
AI safety write model consumes and re-exports the canonical type through
type-only boundaries. Authorization, tenant/RLS, AI safety governance,
transaction, audit, snapshot hydration, and response behavior did not move.
S44y (`02c9efed`) moved approval-status request parsing, `ApprovalStatus`,
`ApprovalStatusInput`, and the read-only four-status vocabulary into
`approvalStatusPrimitives.ts`. The shell imports the canonical type and set for
its two existing read/projection consumers and injects the moved parser into
the approvals route. Route guards, authorization, transaction/RLS, approval
artifacts, template synchronization, audit, and response behavior did not
move.
S44z (`e3d54fdf`) moved usage-report date query validation and period parsing
into `usageReportQueryPrimitives.ts`, with a canonical `UsageReportPeriod`
shape. The shell still injects the parser into the existing report route, which
continues parsing usage and renewal periods before its feature/cache/tenant
guards. Authorization, tenant validation, PostgreSQL read models, evidence
assembly, and response behavior did not move.
S44aa (`ecc7c968`) moved template-use context vocabulary, request parsing,
`TemplateUseContext`, and `WorkerTemplateUseInput` into
`templateUsePrimitives.ts`. `templateWriteModel.ts` consumes and re-exports the
canonical types through type-only boundaries. The shell only injects the moved
parser into the existing route. Feature/cache/tenant guards, authorization,
transaction/RLS, template version updates, usage evidence, audit, and response
behavior did not move.
S44ab (`f5ec67c2`) moved the template-version and template-rollback request
types, their four shared text/tag/timestamp validators, and both bounded JSON
body parsers into `templateVersionPrimitives.ts`. `templateWriteModel.ts`
consumes and re-exports the canonical request types through type-only
boundaries. The shell only injects the two moved parsers into their existing
version and rollback routes. Route guard order, authorization, tenant/RLS,
transactions, version artifacts, rollback semantics, evidence, audit, and
response behavior did not move.
S44ac (`ab7903ef`) moved the template-assignment request type, bounded JSON
parser, and boolean/identifier/due-date helpers into
`templateAssignmentPrimitives.ts`. The shared text and error helpers are now
owned by that primitive module and imported back into the shell for three and
two still-inline consumers respectively. `assignmentWriteModel.ts` consumes
and re-exports the canonical request type through a type-only boundary. The
shell only injects the moved parser into the existing route. Route guard order,
authorization, tenant/RLS, transaction behavior, LMS fallback, assignment
creation, evidence, audit, and response behavior did not move.
S44ad (`045d5a38`) restored the zero-warning SAST/SARIF contract after prior
extractions left dead shell imports/type aliases, an unused factory return
destructure, unused generic parameters, an uncalled duplicate SLA helper, and
four `Array<T>` style warnings. Two stale verifier source tokens were removed
because they required unused shell bindings rather than runtime/type safety;
canonical module ownership, forbidden-inline checks, behavior tests, and route
contracts remain enforced. No request, SQL, auth, tenant/RLS, transaction,
evidence, audit, or response behavior changed.
S44ae (`b0738137`) moved assignment-rubric request parsing, criterion/standard
normalization, and the two canonical rubric request types into
`assignmentRubricPrimitives.ts`. `assignmentWriteModel.ts` consumes and
re-exports those types through type-only boundaries; the shell only injects the
parser into the existing rubric route. The gate pins exact criterion/top-level
allowlists, non-coercing score validation, collection limits, dedupe/sort
semantics, and route option wiring. Authorization, assignment review policy,
tenant/RLS, transaction, rubric persistence, evidence, audit, and response
behavior did not move.
S44af (`1c3a6592`) moved assignment-submission request parsing, safe-text and
identifier validation, error construction, and the canonical submission input
type into `assignmentSubmissionPrimitives.ts`. `submissionWriteModel.ts`
consumes and re-exports the request type through type-only boundaries. The
shell imports the parser for the existing submission route and retains runtime
imports for the three helpers still consumed by the adjacent review parser.
The AST gate pins the exact two-key allowlist, 8,192-character request envelope,
4,000-character response limit, 160-character identifier policy, exact route
wiring, canonical type ownership, and the remaining direct helper call counts.
Authorization, route guard order, tenant/RLS, transaction, submission mutation,
evidence, audit, and response behavior did not move.
S44ag (`7e217365`) moved assignment-submission review parsing, strict score and
optional-boolean validation, rubric-score parsing, and both canonical review
request types into `assignmentSubmissionReviewPrimitives.ts`. The module reuses
the canonical submission error/text/identifier helpers; the shell now imports
only the two submission/review route parsers. `submissionWriteModel.ts`
consumes the review input through a type-only import and re-exports both review
types. The boundary gate requires one exact route registration, exact key sets
bound to top-level canonical rejection, authoritative `Object.keys` targets,
six normalized declaration SHA-256 digests, and negative fixtures for decoy,
expanded, ignored, conditional, swallowed, wrong-target, and early-return
bypasses. Authorization, route guard order, tenant/RLS, transaction, review
mutation, evidence, audit, and response behavior did not move.
S44ah (`7372fa53`) moved assignment-delivery request parsing, the canonical
request type, the optional-note validator, and the delivery/LMS error factories
into `assignmentDeliveryPrimitives.ts`. The mixed delivery/LMS error paths were
preserved byte-for-byte. `submissionWriteModel.ts` consumes and re-exports the
canonical request type through type-only boundaries, while the shell imports
the parser for the existing delivery route and retains the three helpers still
used by adjacent LMS and delivery flows. The boundary gate pins five normalized
declaration SHA-256 digests, exact runtime/type imports, one effective static
route parser, and rejects wrong, duplicate-registration, spread, computed-key,
duplicate-property, shorthand, and method wiring bypasses. Independent review
found three P3 verifier/test gaps across successive passes; all were closed and
the final follow-up found no remaining P1-P3 issue. Authorization, route guard
order, tenant/RLS, transaction, delivery mutation, evidence, audit, and response
behavior did not move.
S44ai (`46a579ed`) moved assignment-LMS-sync request parsing and its canonical
request type into `assignmentLmsSyncPrimitives.ts`. The parser preserves the
intentional split between delivery error handling for envelope checks and LMS
sync error handling for JSON/shape/identifier checks. `lmsSyncWriteModel.ts`
consumes and re-exports the canonical type through type-only boundaries, while
the shell injects only the parser into the existing LMS sync route. The gate
pins both moved declarations by SHA-256 digest, locks the 28,100 line ratchet,
requires one reachable canonical registration, and uses TypeScript symbol and
full non-test Cloudflare dependency-graph analysis to enforce one registrar
call, one physical module reference, and only the declaration/import/call value
references. Seven independent review passes exposed P3 shadowing, reachability,
import-alias, dynamic-import, re-export, and computed-key bypasses; all were
closed and final follow-up found no remaining P1-P3 issue. Authorization, route
guard order, tenant/RLS, transaction, LMS mutation, evidence, audit, and response
behavior did not move.
S44aj (`3a889a4b`) moved LMS readiness-hardening request parsing, its optional
boolean validator, and canonical request type into `lmsReadinessPrimitives.ts`.
`lmsSyncWriteModel.ts` consumes and re-exports the type through a type-only
boundary, while the shell injects only the parser into the existing readiness
route. The gate pins all three moved declarations by SHA-256 digest, requires
the exact runtime/type imports, one reachable canonical registrar call, one
physical registrar-module reference, and only the definition/import/call value
references in the non-test Cloudflare graph. Negative fixtures reject wrong,
duplicate, spread, computed, shorthand, method, namespace, dynamic, alternate,
conditional, and unreachable parser wiring. Authorization, route guard order,
tenant/RLS, transaction, LMS mutation, evidence, audit, and response behavior
did not move.
S44ak (`fc85890f`) moved policy-violation status request parsing and its
canonical `WorkerPolicyViolationStatusInput` type into
`policyViolationStatusPrimitives.ts`. The shell injects only the parser into
the existing policy-violation status route. The gate pins both moved
declarations by SHA-256 digest, requires exact runtime/type imports, one
reachable canonical `statusInputFromRequest` registration, one physical
registrar-module reference, and only the definition/import/call value
references in the non-test Cloudflare graph. Negative fixtures reject wrong,
duplicate, spread, computed, shorthand, method, namespace, dynamic,
conditional, and unreachable parser wiring. Authorization, route guard order,
tenant/RLS, transaction, policy-violation mutation, evidence, audit, and
response behavior did not move.
S44al (`e05fafa0`) moved policy-violation remediation work-order request
parsing and canonical `WorkerPolicyViolationWorkOrdersInput` ownership into
`policyViolationWorkOrderPrimitives.ts`. The shell still injects the parser
into the same existing route, while `customerComplianceWriteModel.ts` consumes
and re-exports the canonical type through type-only boundaries. The parser and
type are normalized-AST identical to the pre-split declarations. The paired
test keeps eight direct behavior cases while explicitly exercising empty and
note-only commands, null/blank/non-string notes, missing Content-Type,
normalization/order/deduplication, empty/exact-100/101-item ID collections,
path safety, exact 500-character notes, identity injection, malformed JSON,
and exact/oversized declared and actual 4,096-character envelopes.

The generic verifier maintenance was deliberately isolated before the runtime
slice in commits `2a160b58` and `48430773`. It preserves the v1 dot-reporter
contract while adding JSON per-file execution evidence, exact TypeScript
symbol ownership with complete semantic ancestry, parser write detection for
direct/destructured/loop targets, Node CommonJS loader provenance, full module
semantic digests, and fail-closed self-tests. The S44al-specific gate pins two
declaration digests, the primitive and test semantic digests, exact canonical
type references, one reachable registrar call, and the real eight-test
execution result. Authorization, route guard order, tenant/RLS, transaction,
policy-violation mutation, evidence, audit, response behavior, credentials,
Cloudflare state, and production deployment did not move. Live production
evidence remains pending.
S44am (`1e118d9d`) moved the bounded user-deprovision request parser and
canonical `WorkerDeprovisionUserInput` type into
`userDeprovisionPrimitives.ts`. The shell still injects the same parser into
the existing user-deprovision route; `userAccessControlWriteModel.ts` consumes
and re-exports the canonical type through a type-only boundary. Normalized AST
digests for the moved type (`d02d7531...bb4f`) and parser
(`fee9847b...4d4`) match the pre-split declarations exactly. The new paired
test captured the missing-module RED state and adds eight direct cases for
teacher/student normalization, exact 3/500 reason limits, invalid reason and
user-type variants, exact keys and identity injection, malformed/non-JSON
input, missing Content-Type, and exact/oversized declared and actual
4,096-character envelopes.

The S44am gate pins both declaration digests, complete primitive/test semantic
digests, exact complete-ancestry TypeChecker ownership, parser binding-write
self-tests, one reachable canonical registrar call, and the executed eight-test
identity from the v1-compatible dot+JSON behavior report. Session proof,
tenant UUID resolution, `set_config('app.tenant_id')`, `security.manage`,
object authorization, transaction, deprovision mutation, evidence, audit,
response behavior, credentials, Cloudflare state, and production deployment
did not move. Live production evidence remains pending.

S44an (`ddca206b`) moved `LaunchSlaMonitorTrigger`,
`WorkerLaunchSlaMonitorInput`, and the bounded launch SLA monitor request
parser into `launchSlaMonitorPrimitives.ts`. The shell imports only the parser
for the existing SLA monitor registrar; `launchWorkOrderWriteModel.ts`
consumes and re-exports both canonical request types through type-only
boundaries. Normalized AST SHA-256 values for the trigger type
(`45bb24d7...d1c2`), request type (`75a5070e...8a69`), and parser
(`949a02e4...4275`) match the pre-split declarations exactly.

The missing-module RED test became eight direct cases covering empty/manual/
scheduled commands, note trimming, blank and exact 500-character notes,
invalid trigger and note variants, exact keys and identity injection,
malformed/non-JSON input, missing Content-Type, and exact/oversized declared
and actual 4,096-character envelopes. The S44an gate pins all three
declaration digests, complete primitive/test semantic digests, exact
complete-ancestry TypeChecker ownership, parser binding-write safety, one
reachable canonical registrar call, the shared launch-text shell consumer
ratchet, and the executed eight-test identity from the v1-compatible dot+JSON
behavior report. Route guard order, Hyperdrive fail-closed checks, session
proof, tenant UUID resolution, `set_config('app.tenant_id')`,
`implementation.manage`, transaction, SLA monitor mutation, evidence, audit,
response behavior, credentials, Cloudflare state, and production deployment
did not move. Live production evidence remains pending.

The dedicated pre-S44ao verifier commit `6e024685` extended canonical type
ownership evidence without weakening its default wrapper ban. Wrapped generic
or intersection uses are accepted only when their complete file and semantic
ancestry multisets match an explicit allowlist. The fail-closed self-test
rejects missing and excess duplicates, unexpected files, malformed references,
malformed expectations, and every wrapped use when no allowlist is supplied.

S44ao (`5e9d79e5`) moved the bounded launch-readiness hardening parser and its
canonical `WorkerLaunchReadinessHardeningInput` base type into
`launchReadinessHardeningPrimitives.ts`. The shell imports the parser and type
separately; `launchReadinessWriteModel.ts` consumes the canonical type through
a type-only import. Existing approval, adoption, and renewal request types
continue to extend the same base type. Normalized AST SHA-256 values for the
type (`5b4b1304...70cc`) and parser (`10aff37f...8d0`) match the pre-split
declarations exactly.

The missing-module RED test became eight direct cases covering empty/true/
false billing commands, absent/null/blank and exact 800-character notes,
non-boolean billing values, invalid and secret-bearing notes, exact keys and
identity injection, malformed/non-JSON input, missing Content-Type, and
exact/oversized declared and actual 4,096-character envelopes. The S44ao gate
pins both declaration digests, complete primitive/test semantic digests, eight
canonical type references including exactly three approved wrapped ancestry
sites, parser binding-write safety, one reachable canonical registrar call,
the shared launch-text shell consumer ratchet, and the executed eight-test
identity from the v1-compatible dot+JSON behavior report. Route guard order,
Hyperdrive fail-closed checks, session proof, tenant UUID resolution,
`set_config('app.tenant_id')`, `implementation.manage`, organization-unit
scope authorization, serializable transaction, launch-readiness mutation,
evidence, audit, snapshot response, credentials, Cloudflare state, and
production deployment did not move. Live production evidence remains pending.

The atomic pre-S44ap prerequisite (`6aa139f4`) moved the shared `timestampMs`
helper unchanged from the shell into `requestPrimitives.ts` instead of
duplicating timestamp semantics in the new domain module. Its normalized AST
SHA-256 remained `5f9ce36d...f298`. A direct RED/GREEN regression covers finite
string and `Date` values, negative timestamps, invalid dates, and non-date
values. The existing request-primitives gate now pins the declaration digest,
exact shell import, binding-write safety, test semantic digest, and executed
Vitest identity. The shell reached 27,656 lines; Worker verification remained
115/115 with 220 files / 3,285 tests and full tests reached 651 files / 5,951
tests. No route, SQL, auth, tenant/RLS, credentials, remote state, or deployment
changed.

S44ap (`3601f713`) moved `WorkerAccessReviewCreationInput`,
`accessReviewIsoInput`, and the bounded creation parser into
`accessReviewCreationPrimitives.ts` (75 lines). The shell imports the parser,
the helper still used by access-review hardening, and the canonical base type;
`accessReviewWriteModel.ts` type-imports and re-exports that canonical type so
its existing public contract and hardening-input inheritance stay intact.
Normalized AST SHA-256 values for the type (`5634f959...f0d8`), helper
(`389b36ac...4654`), and parser (`c691b766...884e`) match the pre-split
declarations exactly.

The missing-module RED test became eight direct cases covering empty and
bounded periods, timezone canonicalization, equal/omitted boundaries, reversed
periods, invalid/null/blank/non-string values, exact keys and identity
injection, malformed/non-JSON input, missing Content-Type, and exact/oversized
declared and actual 2,048-character envelopes. The S44ap gate pins all three
declaration digests, complete primitive/test semantic digests, ten canonical
type references including exactly two approved intersection ancestry sites,
parser/helper binding-write safety, exactly two remaining hardening-helper call
sites, exact parser+helper import ownership, one reachable canonical registrar
call, and the executed eight-test identity. Focused tests passed 58/58; Worker
verification passed 116/116 with 221 files / 3,293 tests; full tests passed 652
files / 5,959 tests; typecheck, lint, route-auth 138/138, object-auth 55/55,
side-effect policy 13/13, SAST/SARIF with zero results/warnings/secrets, audit
with zero vulnerabilities, exact AST parity, and diff checks passed. The shell
reached 27,589 lines and the ratchet tightened from 28,000 to 27,600. Route
guard order, Hyperdrive fail-closed checks, session proof, tenant UUID/RLS,
access-review object authorization, transaction/SQL, mutation, evidence, audit,
response behavior, credentials, Cloudflare state, and production deployment
did not move. Live production evidence remains pending.

Before S44aq, the atomic fail-closed fix `04b9a8b9` corrected a validation gap
found by direct HTTP regression testing: non-string `completionNote` values
(`null`, numbers, booleans, objects, and arrays) previously crossed the parser
boundary and reached the PostgreSQL path, producing a 503 instead of an input
error. The RED test proved that path before the parser gained an explicit type
guard; the corrected behavior returns 400 `invalid_request_body` before a DB
client is opened. The dedicated verifier check pins the corrected parser AST
SHA-256 (`f150c340...28c8`), the HTTP regression declaration digest
(`5ead6063...c7a9`), executed test identity, and binding-write safety. Worker
verification passed 117/117 with 221 files / 3,294 tests; full tests passed 652
files / 5,960 tests; typecheck, lint, route-auth 138/138, object-auth 55/55,
SAST/SARIF, audit, and diff checks passed. The seven-line fail-closed guard
temporarily brought the shell to 27,596 lines under the existing 27,600
ratchet. No SQL, authorization, transaction, credentials, remote state, or
production deployment changed.

S44aq (`34a6324e`) moved the corrected bounded hardening parser and canonical
`WorkerAccessReviewHardeningInput` into
`accessReviewHardeningPrimitives.ts` (83 lines). The shell now imports only the
creation and hardening parsers from their respective primitive modules;
`accessReviewWriteModel.ts` consumes and re-exports the canonical creation and
hardening types through type-only boundaries. Normalized AST SHA-256 values for
the hardening type (`1c9ac353...354ce`) and corrected parser
(`f150c340...28c8`) match the pre-split declarations exactly.

The missing-module RED test became eight direct cases covering canonical empty
and complete timestamps, omitted/blank/exact-boundary notes, non-string/short/
oversized notes, equal/omitted/reversed/invalid periods, exact keys and identity
or secret injection, malformed/non-JSON input, missing Content-Type, and exact/
oversized declared and actual 4,096-character envelopes. The S44aq gate pins
both declaration digests, complete primitive (`163dd325...7da5`) and test
(`4870c0e1...ee46`) semantic digests, seven canonical type references, parser
binding-write safety, two helper calls owned by the new parser, one reachable
registrar, and executed eight-test identity. The S44ap gate was tightened to
the new ownership graph: the creation parser has one shell import, zero shell
helper calls, and nine canonical creation-type references including one
approved wrapped use. Focused tests passed 66/66; Worker verification passed
118/118 with 222 files / 3,302 tests; full tests passed 653 files / 5,968 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy 13/13,
SAST/SARIF with zero results/warnings/secrets, audit with zero vulnerabilities,
exact AST parity, and diff checks passed. The shell reached 27,517 lines under
the unchanged 27,600 ratchet. Route guard order, Hyperdrive fail-closed checks,
session proof, tenant UUID/RLS, access-review object authorization,
transaction/SQL, mutation, evidence, audit, response behavior, credentials,
Cloudflare state, managed PostgreSQL, and production deployment did not move.
Live production evidence remains pending.

S44ar (`bffca3fe`) moved the bounded access-review completion parser and
canonical `WorkerAccessReviewCompletionInput` into
`accessReviewCompletionPrimitives.ts` (84 lines). The shell imports only the
parser for the existing completion registrar; `accessReviewWriteModel.ts`
type-imports and re-exports the canonical input while retaining all SQL,
transaction, session authority, tenant/RLS, object authorization, mutation,
evidence, and audit ownership. Normalized AST SHA-256 values for the type
(`154e059a...75db`) and parser (`0b1fc092...ca80`) match both pre-split
declarations exactly.

The missing-module RED test became eight direct cases covering trimmed and
exact 3/800-character completion notes, omitted findings, stable ID
deduplication, exact 140-character IDs, empty and exact 200-item finding lists,
invalid collection/identifier types, exact keys and identity or secret
injection, malformed/non-JSON input, missing Content-Type, and exact/oversized
declared and actual 65,536-character envelopes. The S44ar gate pins both
declaration digests, complete primitive (`c442341f...0640`) and test
(`2a605d87...62b1`) semantic digests, eight canonical type references including
one exact wrapped return-type use, parser binding-write safety, one reachable
registrar, robust negative route-wiring fixtures, and executed eight-test
identity. Focused completion route/parser/write-model plus Worker tests passed
1,031/1,031; Worker verification passed 119/119 with 223 files / 3,310 tests;
full tests passed 654 files / 5,976 tests; typecheck, lint, route-auth 138/138,
object-auth 55/55, side-effect policy 13/13, SAST/SARIF with zero results/
warnings/secrets, audit with zero vulnerabilities, exact AST parity, and diff
checks passed. The shell reached 27,441 lines and the ratchet tightened from
27,600 to 27,500. Route/response behavior, access-review SQL, session proof,
tenant UUID/RLS, object authorization, transaction/mutation ordering,
credentials, Cloudflare state, managed PostgreSQL, and production deployment
did not move. Live production evidence remains pending.

S44as (`6a79a3fd`) moved the bounded user-role update parser, canonical
`WorkerUserRolesInput`, and its exact six-role local vocabulary into
`userRolesPrimitives.ts` (75 lines). The shell imports only the parser for the
existing access-control registrar; `userAccessControlWriteModel.ts`
type-imports and re-exports the canonical input while retaining all user-row
locking, owner-role invariants, session authority, tenant/RLS, SQL, mutation,
evidence, and audit ownership. Normalized AST SHA-256 values for the local
`EnterpriseRole` vocabulary type (`159ca80b...43ef`), input type
(`af2e1d79...9ea8`), and parser (`15623915...19cb`) match their pre-split
declarations exactly.

The missing-module RED test became eight direct cases covering the exact
six-role boundary and request order, whitespace normalization, preserved
duplicates for write-model normalization, missing/non-array/empty/oversized
collections, blank/unknown/non-string roles, exact keys and identity or secret
injection, malformed/non-JSON input, missing Content-Type, and exact/oversized
declared and actual 4,096-character envelopes. The S44as gate pins all three
declaration digests, complete primitive (`95caac9b...1f55`) and test
(`b9728658...5b18`) semantic digests, six canonical input-type references,
zero wrapped references, parser binding-write safety, one reachable shared
access-control registrar, robust negative route-wiring fixtures, and executed
eight-test identity. The common exact-wiring analyzer was narrowly extended to
recognize an explicit property whose option and parser names are identical;
shorthand, method, spread, computed, duplicate, namespace, dynamic, early-
return, and unreachable wiring remain rejected. Focused tests passed
1,048/1,048; Worker verification passed 120/120 with 224 files / 3,318 tests;
full tests passed 655 files / 5,984 tests; typecheck, lint, route-auth 138/138,
object-auth 55/55, side-effect policy 13/13, SAST/SARIF with zero results/
warnings/secrets, audit with zero vulnerabilities, exact AST parity, and diff
checks passed. The shell reached 27,387 lines and the ratchet tightened from
27,500 to 27,400. Route/response behavior, role mutation SQL, owner safeguards,
session proof, tenant UUID/RLS, object authorization, transaction ordering,
credentials, Cloudflare state, managed PostgreSQL, and production deployment
did not move. Live production evidence remains pending.

S44at (`8f1afb6f`) moved the bounded role-permission parser, canonical
`WorkerRolePermissionsInput`, `normalizeWorkerRolePermissions`, and the exact
21-permission local vocabulary into `rolePermissionsPrimitives.ts` (120
lines). The shell imports the parser and normalizer for the existing access-
control registrar and write-model dependency; `userAccessControlWriteModel.ts`
type-imports and re-exports the parser-authoritative request type, replacing
its broader duplicate `string[]` declaration while retaining all row locks,
owner/locked-role invariants, session authority, tenant/RLS, SQL, mutation,
evidence, and audit ownership. Normalized AST SHA-256 values for
`EnterprisePermission` (`3d474365...adc6`), the 21-permission vocabulary
(`54e34aa7...2ab`), input (`af70bd81...9ad`), normalizer
(`c8690dfe...7166`), and parser (`0a2859c6...61c`) match their pre-split
declarations exactly.

The missing-module RED test became eight direct cases covering first-seen
deduplication through both helper and parser, every permission and the exact
20-item request boundary, invalid collections and entries, exact keys and
identity or secret injection, malformed/non-JSON input, missing Content-Type,
and exact/oversized declared and actual 4,096-character envelopes. The S44at
gate pins four declaration digests, complete primitive
(`c4ec5bf6...2847`) and test (`dff74ce2...48ce`) semantic digests, seven
canonical input-type references with zero wrappers, parser and helper binding-
write safety, exactly one helper call in the primitive parser, one reachable
shared access-control registrar, robust negative route-wiring fixtures, and
executed eight-test identity. Focused parser/route/write-model plus Worker
tests passed 1,048/1,048; Worker verification passed 121/121 with 225 files /
3,326 tests; full tests passed 656 files / 5,992 tests; typecheck, lint, route-
auth 138/138, object-auth 55/55, side-effect policy 13/13, SAST/SARIF with zero
results/warnings/secrets, audit with zero vulnerabilities, exact AST parity,
and diff checks passed. The shell reached 27,321 lines under the unchanged
27,400 ratchet. Route/response behavior, role-permission SQL, owner/locked-role
safeguards, session proof, tenant UUID/RLS, object authorization, transaction
ordering, mutation/evidence/audit behavior, credentials, Cloudflare state,
managed PostgreSQL, and production deployment did not move. Live production
evidence remains pending.

S44au (`5ad97ee3`) moved the bounded launch work-order SLA review parser and
canonical `WorkerLaunchWorkOrderSlaReviewInput` into
`launchWorkOrderSlaReviewPrimitives.ts` (81 lines). The shell imports only the
parser for the existing SLA-review registrar; `launchWorkOrderWriteModel.ts`
type-imports and re-exports the canonical input while retaining all SLA state
calculation, work-order selection/mutation, PostgreSQL SQL, session authority,
tenant/RLS, transaction, notification, operational-record, and audit
ownership. The parser continues to consume the canonical shared
`launchInputSafeText` helper. Normalized AST SHA-256 values for the input
(`23622339...6bff`) and parser (`9e4c20a6...c82d`) match both pre-split shell
and write-model declarations exactly.

The missing-module RED test became eight direct cases covering empty and
normalized commands, exact 1/168 due-soon and 1/720 escalation limits, exact
500-character notes, invalid numeric/note values, unknown keys and identity or
secret injection, every non-object JSON root, malformed/non-JSON input,
missing Content-Type, and exact/oversized declared and actual 4,096-character
envelopes. The S44au gate pins both declaration digests, complete primitive
(`959a0072...7c31`) and test (`3dfc6173...b22d`) semantic digests, seven
canonical input references with zero wrappers, parser and imported-helper
binding-write safety, exactly one helper call in the primitive parser, one
reachable canonical registrar, robust negative route-wiring fixtures, and
executed eight-test identity. The shared launch-input gate still proves eight
live `launchInputSafeText` consumers after the ownership move, and its generic
binding-write self-test now covers imported bindings plus local-shadow
exclusion. Focused parser/route/write-model plus Worker tests passed
1,010/1,010; Worker verification passed 122/122 with 226 files / 3,334 tests;
full tests passed 657 files / 6,000 tests; typecheck, lint, route-auth 138/138,
object-auth 55/55, side-effect policy 13/13, SAST/SARIF with zero results/
warnings/secrets, audit with zero vulnerabilities, exact AST parity, and diff
checks passed. The shell reached 27,244 lines and the ratchet tightened from
27,400 to 27,300. Route/response behavior, SLA-review SQL and calculations,
session proof, `implementation.manage`, tenant UUID/RLS, object authorization,
transaction/mutation/notification/evidence/audit ordering, credentials,
Cloudflare state, managed PostgreSQL, and production deployment did not move.
Live production evidence remains pending.

S44av (`d2e4f082`) moved the bounded launch-operations policy parser and
canonical `WorkerLaunchOperationsPolicyInput` into
`launchOperationsPolicyPrimitives.ts` (84 lines). The shell imports only the
parser for the existing launch-operations-policy registrar;
`tenantSettingsWriteModel.ts` type-imports and re-exports the canonical input
while retaining the policy update SQL, session authority,
`implementation.manage`, tenant UUID/RLS, transaction, persistence,
operational-record, and audit ownership. Normalized AST SHA-256 values for the
input (`70e317a0...529`) and parser (`73ac3fc5...8ae`) match the pre-split shell
declarations exactly; the former write-model `Omit` alias was removed in favor
of the single parser-authoritative type.

The missing-module RED test became nine direct cases covering complete policy
preservation, exact 1/168 due-soon and 1/720 escalation boundaries,
independent booleans, missing/unknown/identity/secret fields, invalid switch
and numeric values, every non-object JSON root, empty/malformed/non-JSON input,
missing Content-Type, and exact/oversized declared and actual 4,096-character
envelopes. The S44av gate pins both declaration digests, complete primitive
(`05656e8a...ff9`) and test (`4b14a243...45b`) semantic digests, six canonical
type references with zero wrappers, parser binding-write safety, one reachable
canonical registrar, robust negative route-wiring fixtures, and executed
nine-test identity. Focused parser/route/write-model tests passed 22/22;
Worker verification passed 123/123 with 227 files / 3,343 tests; full tests
passed 658 files / 6,009 tests; typecheck, lint, route-auth 138/138,
object-auth 55/55, side-effect policy 13/13, SAST/SARIF with zero findings,
dependency audit with zero vulnerabilities, Cloudflare deployment contract
8/8, and a local production-config Wrangler dry-run passed. The shell reached
27,163 lines and the ratchet tightened from 27,300 to 27,200.

The separate pre-S44av control-restoration commit `11c02ef9` classified 13
synthetic historical Gitleaks findings by exact commit/file/rule/line
fingerprint; it added no broad file or rule allowlist. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities. Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings; those are not represented as zero-warning coverage. Route and
response behavior, production feature flags, policy SQL and mutation order,
session proof, tenant/RLS, credentials, Cloudflare remote state, managed
PostgreSQL, and production deployment did not move. Managed PostgreSQL and live
production evidence remain pending.

S44aw (`62740d00`) moved the bounded launch-approval hardening parser and
canonical `WorkerLaunchApprovalHardeningInput` into
`launchApprovalHardeningPrimitives.ts` (78 lines). The shell imports the parser
for the existing launch-approval-hardening registrar and type-imports the
canonical input only for the still-local adoption-readiness wrapper;
`launchReadinessWriteModel.ts` type-imports that same canonical input while
retaining launch approval SQL, session authority, `implementation.manage`,
tenant UUID/RLS, transaction, mutation, operational-record, and audit
ownership. Normalized AST SHA-256 values for the input
(`763d311c...8ad4`) and parser (`854a983c...ea6`) match the pre-split shell and
write-model declarations exactly.

The missing-module RED test became nine direct cases covering empty and
independent boolean commands, normalized and exact 800-character notes,
omitted/null/blank notes, invalid switches and notes, unknown/identity/secret
fields, every non-object JSON root, malformed/non-JSON input, missing
Content-Type, and exact/oversized declared and actual 4,096-character
envelopes. The S44aw gate pins both declaration digests, complete primitive
(`d662b9d1...873`) and test (`48642a1b...029`) semantic digests, nine canonical
type references with three exact allowlisted wrappers, parser/imported-helper
binding-write safety, exactly two imported-helper call sites, one reachable
canonical registrar, robust negative route-wiring fixtures, and executed
nine-test identity. The inherited launch-readiness base-type gate now proves
seven references with two exact wrappers, and the shared launch-input gate
continues to prove eight live consumers.

Focused parser/route/write-model tests passed 22/22; Worker verification passed
124/124 with 228 files / 3,352 tests; full tests passed 659 files / 6,018 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings, dependency audit with zero
vulnerabilities, Cloudflare deployment contract 8/8, and a local
production-config Wrangler dry-run passed. Post-runtime-commit Semgrep,
Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 27,091 lines and the ratchet tightened from
27,200 to 27,100. Route/response behavior, production feature flags, launch
approval SQL and mutation order, session proof, tenant/RLS, object
authorization, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not move. Managed PostgreSQL and live production
evidence remain pending.

The separate post-S44aw control-restoration commit `2b040e0d` replaced 27
credential-shaped PostgreSQL literals in existing redaction tests with
explicit synthetic fixture identities: 26 now use the reserved `.invalid`
domain and one local write-model fixture remains on localhost with fixture-
named credentials and database. No scanner allowlist was added and no
production source changed. Full tests remained 659 files / 6,018 tests, Worker
verification remained 124/124, SecOps provenance passed all 30 controls, and
post-commit Semgrep, Gitleaks, and OSV Scanner evidence reported zero blocked
findings or vulnerabilities with the same 10 disclosed non-fatal TSX partial-
parse warnings.

S44ax (`2ed24c44`) moved the bounded adoption-readiness hardening parser and
canonical `WorkerAdoptionReadinessHardeningInput` into
`adoptionReadinessHardeningPrimitives.ts` (110 lines). The shell imports the
parser for the existing adoption-readiness registrar and type-imports the
canonical input for the still-local renewal wrapper and adoption helper
signatures; `launchReadinessWriteModel.ts` type-imports and re-exports the same
canonical input while retaining launch/adoption SQL, session authority,
`implementation.manage`, tenant UUID/RLS, object authorization, transaction,
mutation, operational-record, and audit ownership. Normalized AST SHA-256
values for the input (`5b7384d5...8c0b`) and parser (`09f3874b...2fc1`) match
both pre-split shell and write-model declarations exactly.

The missing-module RED test became nine direct cases covering empty and all
independent boolean commands, normalized/exact-boundary notes and integration
ids, omitted/null/blank notes, invalid switches/integration ids/notes,
unknown/identity/secret fields, every non-object JSON root,
malformed/non-JSON input, missing Content-Type, and exact/oversized declared
and actual 4,096-character envelopes. The S44ax gate pins both declaration
digests, complete primitive (`b4c76548...bd92`) and test
(`c9939272...c551`) semantic digests, 18 canonical type references with six
exact allowlisted wrappers, parser/imported-helper binding-write safety,
exactly four helper call sites, one reachable canonical registrar, robust
negative route-wiring fixtures, and executed nine-test identity. The parent
launch-approval gate now proves eight references with two wrappers and rejects
the stale shell type import; the shared launch-input gate continues to prove
eight live consumers.

Focused parser/route/write-model tests passed 22/22; Worker verification passed
125/125 with 229 files / 3,361 tests; full tests passed 660 files / 6,027 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,987 lines and the ratchet tightened from
27,100 to 27,000. Route/response behavior, production feature flags,
launch/adoption SQL and mutation order, session proof, tenant/RLS, object
authorization, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not move. Managed PostgreSQL and live production
evidence remain pending.

S44ay (`b57894df`) moved the bounded renewal-readiness hardening parser and
canonical `WorkerRenewalReadinessHardeningInput` into
`renewalReadinessHardeningPrimitives.ts` (124 lines). The shell imports only
the parser for the existing renewal-readiness registrar;
`launchReadinessWriteModel.ts` type-imports the canonical input while retaining
renewal SQL, session authority, `implementation.manage`, tenant UUID/RLS,
object authorization, transaction, mutation, operational-record, evidence,
and audit ownership. The new module type-imports its adoption parent and report
format, so neither introduces a runtime dependency. Normalized AST SHA-256
values for the input (`77a7e3a2...36f5`) and parser (`e0886648...2dd`) match
the pre-split shell and write-model declarations exactly.

The missing-module RED test became nine direct cases covering empty and all
independent boolean commands, both export formats, normalized and exact-
boundary notes/integration ids, omitted/null/blank notes, invalid switches,
formats, ids and notes, unknown/identity/secret fields, every non-object JSON
root, malformed/non-JSON input, missing Content-Type, and exact/oversized
declared and actual 4,096-character envelopes. The S44ay gate pins both
declaration digests, complete primitive (`f76850c2...fbe8`) and test
(`c93f11bf...c635`) semantic digests, seven canonical type references with one
exact allowlisted wrapper, parser/imported-helper binding-write safety,
exactly four helper call sites, type-only report-format ownership, one reachable
canonical registrar, robust negative route-wiring fixtures, and executed nine-
test identity. The parent adoption gate now proves 18 references with five
wrappers, and the shared launch-input gate continues to prove eight consumers.

Focused parser/route/write-model tests passed 22/22; Worker verification passed
126/126 with 230 files / 3,370 tests; full tests passed 661 files / 6,036 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,870 lines and the ratchet tightened from
27,000 to 26,900, with 614 functions, 269 top-level type aliases, zero dead
aliases, and zero classes. Route/response behavior, production feature flags,
renewal SQL and mutation order, session proof, tenant/RLS, object authorization,
credentials, Cloudflare remote state, managed PostgreSQL, and production
deployment did not move. Managed PostgreSQL and live production evidence
remain pending.

S44az (`4d3a53ea`) moved the bounded district launch unit-action parser,
private four-action vocabulary, and canonical
`WorkerDistrictLaunchUnitAction` / `WorkerDistrictLaunchUnitActionInput` into
`districtLaunchUnitActionPrimitives.ts` (86 lines). The shell imports only the
parser. `districtLaunchUnitActionWriteModel.ts` type-imports the canonical
Worker types and alias re-exports its existing `DistrictLaunchUnitAction` /
`DistrictLaunchUnitActionInput` public names, preserving current consumers
without creating shadow declarations. District launch SQL, session authority,
`implementation.manage`, tenant UUID/RLS, organization-unit object
authorization, transaction, mutation, work-order/notification creation,
operational-record, evidence, and audit ownership remain in the write model.

The missing-module RED test became nine direct cases covering all four actions,
normalized and exact-boundary organization-unit ids and notes, absent/null/
blank notes, required and exact fields, identity/secret injection, invalid
actions/ids/notes, every non-object JSON root, malformed/non-JSON input,
missing Content-Type, and exact/oversized declared and actual 4,096-character
envelopes. Action (`eac9aeda...6c29`), input (`bfc9e48f...4083`), vocabulary
(`adb047ff...bbc5`), and parser (`780288c7...b9b`) normalized-AST digests match
the pre-split shell exactly; two additional alias-normalized digests preserve
the write model's former public type declarations. The S44az gate also pins the
primitive (`e4e4ba60...c06df`) and test (`2570e40b...eacd`) semantic digests,
nine canonical references and zero wrappers for each type, parser/imported-
helper binding-write safety, exactly three helper/vocabulary call sites, one
reachable canonical registrar, robust negative route-wiring fixtures, and
executed nine-test identity. The shared launch-input gate continues to prove
eight consumers.

Focused parser/route/write-model tests passed 20/20; Worker verification passed
127/127 with 231 files / 3,379 tests; full tests passed 662 files / 6,045 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,791 lines and the ratchet tightened from
26,900 to 26,800, with 613 functions, 267 top-level type aliases, zero dead
aliases, and zero classes. Route/response behavior, production feature flags,
district launch SQL and mutation order, session proof, tenant/RLS, object
authorization, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not move. Managed PostgreSQL and live production
evidence remain pending.

S44ba (`7a3702ca`) moved the bounded student-create parser, canonical
`WorkerCreateStudentInput`, private student name/grade validators, and shared
student/classroom/organization-unit identifier validator into
`studentIdentityPrimitives.ts` (92 lines). The shell imports the parser for the
existing student-create registrar and the shared identifier for the still-inline
data-subject-request/data-export parsers. `rosterIdentityWriteModel.ts`
type-imports and re-exports the canonical input while retaining student SQL,
session authority, tenant UUID/RLS, classroom and organization-unit object
authorization, capacity checks, transaction, mutation, evidence, and audit
ownership.

The missing-module RED test became eight direct cases covering normalization,
optional organization-unit omission, exact name/grade/identifier boundaries,
invalid names/grades/classroom and organization-unit ids, unknown fields,
identity/secret injection, every non-object JSON root, malformed/non-JSON input,
missing Content-Type, and exact/oversized declared and actual 8,192-character
envelopes. Input (`74227e8f...87c`), private name (`aa330cf3...b7c`), private
grade (`21c017e0...1c9`), identifier (`dce8d432...835`), and parser
(`44f4ae64...3248`) normalized-AST digests match the pre-split declarations
exactly. The S44ba gate also pins the primitive (`308bbcab...dae`) and test
(`4345dafe...a11`) semantic digests, six canonical type references with zero
wrappers, parser/helper/import binding-write safety, the exact five shared
identifier call sites across the shell and primitive module, one reachable
canonical registrar, robust negative route-wiring fixtures, and executed
eight-test identity.

Focused parser/route/write-model tests passed 50/50; Worker verification passed
128/128 with 232 files / 3,387 tests; full tests passed 663 files / 6,053 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,706 lines under the unchanged 26,800
ratchet, with 609 functions, 266 top-level type aliases, zero dead aliases, and
zero classes. Route/response behavior, production feature flags, student SQL
and mutation order, session proof, tenant/RLS, object authorization,
credentials, Cloudflare remote state, managed PostgreSQL, and production
deployment did not move. Managed PostgreSQL and live production evidence
remain pending.

S44bb (`dd524a81`) moved the bounded classroom-create parser, canonical
`WorkerCreateClassroomInput`, private classroom name/identifier helpers,
private seven-subject vocabulary, and shared grade-level/student-count/subject-
focus validators into `classroomIdentityPrimitives.ts` (143 lines). The shell
imports the parser for the existing classroom-create registrar and the three
shared validators for the still-inline roster classroom/student row parsers.
`rosterIdentityWriteModel.ts` type-imports and re-exports the canonical input
while retaining classroom SQL, session authority, tenant UUID/RLS, teacher and
organization-unit object authorization, transaction, mutation, evidence, and
audit ownership.

The missing-module RED test became nine direct cases covering normalization,
default student count, optional organization-unit omission, all subject values,
stable deduplication, exact name/grade/id/count/collection boundaries, invalid
names/grades/ids/counts/subjects, unknown fields, identity/secret injection,
every non-object JSON root, malformed/non-JSON input, missing Content-Type, and
exact/oversized declared and actual 8,192-character envelopes. Input
(`b1e096ef...b7b`), vocabulary (`f208c15f...b18`), name
(`e96c2e08...e4b`), grade (`2dffd41f...4a2`), identifier
(`c661c987...35c`), count (`4a78dfd1...16b`), subject-focus
(`c999473d...085`), and parser (`519fe494...3e4`) normalized-AST digests match
the pre-split declarations exactly. The S44bb gate also pins the primitive
(`ddec6ee2...cb0`) and test (`4759a3ea...60f`) semantic digests, seven
canonical type references with zero wrappers, parser/helper/import binding-
write safety, the exact 11 helper/vocabulary call sites across shell and
primitive module, one reachable canonical registrar, robust negative route-
wiring fixtures, and executed nine-test identity.

Focused parser/route/write-model tests passed 51/51; Worker verification passed
129/129 with 233 files / 3,396 tests; full tests passed 664 files / 6,062 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,573 lines and the ratchet tightened from
26,800 to 26,600, with 603 functions, 265 top-level type aliases, zero dead
aliases, and zero classes. Route/response behavior, production feature flags,
classroom/roster SQL and mutation order, session proof, tenant/RLS, object
authorization, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not move. Managed PostgreSQL and live production
evidence remain pending.

S44bc (`1d5a82ed`) moved the bounded risk-remediation plan parser and canonical
`WorkerCreateRiskRemediationPlanInput` into
`riskRemediationPlanPrimitives.ts` (113 lines). The shell imports only the
parser for the existing risk-remediation registrar;
`riskRemediationWriteModel.ts` type-imports and re-exports the canonical input
while retaining risk reads, session authority, tenant UUID/RLS, object
authorization, notification/work-order construction, transaction, mutation,
operational-record, evidence, and audit ownership.

The missing-module RED test became nine direct cases covering an empty command,
all switches, normalized risk ids and notes, preserved ordering/duplicates,
exact 12-item/200-character/500-character boundaries, an explicitly empty risk
list, blank-note omission, invalid collections/entries/switches/notes, unknown
fields, identity/secret injection, every non-object JSON root, malformed/non-
JSON input, missing Content-Type, and exact/oversized declared and actual
4,096-character envelopes. Input (`55114d67...49e`) and parser
(`577ebac0...24b`) normalized-AST digests match the pre-split shell and write-
model declarations exactly. The S44bc gate also pins the primitive
(`59193725...6ef`) and test (`9b62ccdb...8c4`) semantic digests, nine canonical
type references with zero wrappers, parser/imported-helper binding-write
safety, one reachable canonical registrar, robust negative route-wiring
fixtures, and executed nine-test identity.

Focused parser/route/write-model tests passed 21/21; Worker verification passed
130/130 with 234 files / 3,405 tests; full tests passed 665 files / 6,071 tests;
typecheck, lint, route-auth 138/138, object-auth 55/55, side-effect policy
13/13, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
and a local production-config Wrangler dry-run passed. Post-runtime-commit
Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked findings or
vulnerabilities; Semgrep still reports 10 non-fatal pre-existing TSX partial-
parse warnings. The shell reached 26,463 lines and the ratchet tightened from
26,600 to 26,500, with 602 functions, 264 top-level type aliases, zero dead
aliases, and zero classes. Route/response behavior, production feature flags,
risk SQL and mutation order, session proof, tenant/RLS, object authorization,
credentials, Cloudflare remote state, managed PostgreSQL, and production
deployment did not move. Managed PostgreSQL and live production evidence
remain pending.

S44bd (`a805c298`) moved the bounded AI outbox claim parser, shared integer-body
helper, and canonical `AiOutboxClaimInput` into
`aiOutboxClaimPrimitives.ts` (98 lines). The shell imports the parser for both
the claim and dispatch registrars and retains the helper for the still-inline
dispatch-result parser. `aiOutboxWriteModel.ts` type-imports and re-exports the
canonical claim input while retaining claim locking, event SQL, tenant GUC/RLS,
session authority, queue enqueue, transaction, mutation, evidence, and audit
ownership.

The missing-module RED test became nine direct cases covering no-body and blank-
body defaults, null fallback, numeric-string normalization, exact integer and
2,048-character envelope boundaries, invalid limits and stale-processing
windows, malformed/non-JSON input, every non-object JSON root, unknown fields,
identity injection, and secret-field rejection. Input (`6afd6b36...63c5`),
helper (`65f6632a...4de`), and parser (`01715b05...f12`) normalized-AST digests
match the pre-split shell/write-model declarations exactly. The S44bd gate also
pins primitive (`a7a79c14...3423`) and test (`9fcd3a49...3d6b`) semantic
digests, five canonical type references with zero wrappers, three exact helper
call sites, parser/helper/import binding-write safety, two reachable canonical
registrars, 20 fail-closed shared-route-wiring fixtures, and executed nine-test
identity.

Focused parser/claim/dispatch/dispatch-result/write-model tests passed 60/60;
Worker verification passed 131/131 with 235 files / 3,414 tests; full tests
passed 666 files / 6,080 tests; typecheck, lint, route-auth 138/138, object-auth
55/55, side-effect policy 13/13, SAST/SARIF with zero findings or warnings,
dependency audit with zero vulnerabilities, SecOps provenance 30/30,
Cloudflare deployment contract 8/8, and a local production-config Wrangler
dry-run passed. Post-runtime-commit Semgrep, Gitleaks, and OSV Scanner evidence
reports zero blocked findings or vulnerabilities; Semgrep still reports 10
non-fatal pre-existing TSX partial-parse warnings. The shell reached 26,373
lines and the ratchet tightened from 26,500 to 26,400, with 600 functions, 263
top-level type aliases, zero dead aliases, and zero classes. Route/response
behavior, production feature flags, outbox SQL and mutation order, session
proof, tenant/RLS, object authorization, queue behavior, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment did not
move. Managed PostgreSQL and live production evidence remain pending.

S44be (`6fb40506`) moved the AI outbox dispatch-result parser, canonical
`AiOutboxDispatchResultInput` / `AiOutboxDispatchResultOutcome`, outcome
allowlist, and secret-safe error-message validator into
`aiOutboxDispatchResultPrimitives.ts` (113 lines). The shell imports only the
parser for the existing dispatch-result registrar. `aiOutboxWriteModel.ts`
type-imports the canonical input and re-exports both public types while
retaining event-id authorization, dispatch SQL, session authority, tenant
GUC/RLS, queue-result handling, transaction, mutation, evidence, and audit
ownership. The shared bounded-integer helper now has no shell consumer and is
called from the new primitive boundary.

The missing-module RED test became nine direct cases covering sent/retrying/
failed outcomes, trimming and retry defaults, exact 2,000-character error,
30/86,400-second retry, and 4,096-character envelope boundaries, invalid
outcomes and retry values, sent-field exclusivity, secret-bearing errors,
unknown fields, identity injection, every non-object JSON root, malformed/non-
JSON input, and absent bodies. Outcome (`57447033...306`), input
(`020d7ca0...52c`), allowlist (`cdbb14b6...342`), secret pattern
(`c5f7d6ca...67e`), error validator (`66c31f97...c51`), and parser
(`5df192f9...bd1`) normalized-AST digests match the pre-split shell/write-model
declarations exactly. The S44be gate also pins primitive (`69f9edea...022`) and
test (`565aff51...6d8`) semantic digests, seven input and six outcome canonical
references with zero wrappers, six exact helper/allowlist call sites,
parser/helper/import binding-write safety, one reachable registrar, 16
fail-closed route-wiring fixtures, and executed nine-test identity. The S44bd
gate was advanced without weakening so its shared helper ownership now proves
the real dispatch-result primitive consumer instead of the removed shell use.

Focused parser/route/write-model/queue/claim-helper tests passed 56/56; Worker
verification passed 132/132 with 236 files / 3,423 tests; full tests passed 667
files / 6,089 tests; typecheck, lint, route-auth 138/138, object-auth 55/55,
side-effect policy 13/13, SAST/SARIF with zero findings or warnings, dependency
audit with zero vulnerabilities, SecOps provenance 30/30, Cloudflare deployment
contract 8/8, and a local production-config Wrangler dry-run passed. Post-
runtime-commit Semgrep, Gitleaks, and OSV Scanner evidence reports zero blocked
findings or vulnerabilities; Semgrep still reports 10 non-fatal pre-existing
TSX partial-parse warnings. The shell reached 26,263 lines and the ratchet
tightened from 26,400 to 26,300, with 598 functions, 261 top-level type aliases,
zero dead aliases, and zero classes. Route/response behavior, production
feature flags, outbox SQL and mutation order, session proof, tenant/RLS, object
authorization, queue behavior, credentials, Cloudflare remote state, managed
PostgreSQL, and production deployment did not move. Managed PostgreSQL and live
production evidence remain pending.

S44bf (`5b3585d3`) moved the AI outbox read status/limit query parser and
canonical `EnterpriseOutboxEventStatus` into
`aiOutboxReadQueryPrimitives.ts` (43 lines). The new boundary deliberately
reuses the existing generic `AiOutboxEventsFilter` from
`aiJobsMediaReadModel.ts` instead of creating a second filter contract. The
shell imports only `aiOutboxEventsFiltersFromRequest` for the existing read
registrar; outbox read SQL, permission enforcement, session authority, tenant
GUC/RLS, response mapping, evidence, and audit ownership did not move.

The missing-module RED test became nine direct cases covering an empty filter,
all four canonical statuses, whitespace normalization, exact 1/100 limit
boundaries, blank status behavior, duplicate status/limit rejection, unknown
and case-mismatched statuses, malformed/out-of-range limits, and ignored
identity-shaped parameters. Four normalized TypeScript AST declaration digests
and the legacy parser parity digest (`0b2fed36...a6c`) preserve the pre-split
behavior. The gate pins primitive (`5fa4905c...b9a`) and test
(`c1f77220...61d`) semantic digests, the canonical filter declaration digest
(`5945e722...b88`), four filter and six status references, three exact helper
call sites, parser/helper/import binding-write safety, one reachable registrar,
16 fail-closed route-wiring fixtures, and executed nine-test identity.

Focused parser/read-route/read-model/queue tests passed 26/26; Worker
verification passed 133/133 with 237 files / 3,432 tests; full tests passed 668
files / 6,098 tests; typecheck, lint, route-auth 138/138, object-auth 55/55,
side-effect policy 13/13, SAST/SARIF with zero findings or warnings, dependency
audit with zero vulnerabilities, SecOps provenance 30/30, Cloudflare deployment
contract 8/8, and a local production-config Wrangler dry-run passed. Post-
runtime-commit Semgrep, Gitleaks, OSV Scanner, and tracked-source SecOps evidence
passed. During this slice, tracked-source SecOps correctly rejected two S44be
negative-test secret-pattern fixtures; commit `5eac2aaa` marked both as explicit
rejection fixtures without changing their semantic test digest, after which
SecOps returned 30/30. This also exposes a pipeline sequencing debt: the
tracked-source scan must eventually inspect staged/untracked candidate files,
not only already committed files. The shell reached 26,223 lines under the
unchanged 26,300-line ratchet, with 596 functions, 259 top-level type aliases,
zero dead aliases, and zero classes. Route/response behavior, production
feature flags, outbox SQL, session proof, tenant/RLS, object authorization,
credentials, Cloudflare remote state, managed PostgreSQL, and production
deployment did not move. Managed PostgreSQL and live production evidence
remain pending.

S44bg (`6fad076e`) moved the AI model-config create and policy-rollback
request parsers plus canonical `AiModelConfigWriteInput` and
`AiModelConfigPolicyRollbackInput` into
`aiModelConfigWritePrimitives.ts` (250 lines). The shell imports both parsers
for the existing AI-config registrar and retains only the exported bounded-
string helper for the still-inline provider-credential parser.
`aiProviderConfigWriteModel.ts` now type-imports and re-exports the canonical
inputs instead of maintaining structurally duplicated copies; model-config
SQL, session authority, tenant GUC/RLS, transaction, mutation, readback,
evidence, and audit ownership did not move.

Before extraction, commit `503ecd88` added a real HTTP regression and corrected
invalid provider, modality, and status vocabulary handling from a generic 503
to a controlled 400 `invalid_request_body` before PostgreSQL. The extraction
then preserved that corrected declaration exactly. The missing-module RED test
became ten direct cases covering complete/default commands, every provider,
modality, and status, strict fields, policy secret rejection, exact field and
16,384-character envelopes for both create and rollback, malformed/missing/
non-JSON input, oversized declared/actual bodies, and identity injection.
Eight normalized TypeScript declaration digests match the corrected pre-split
shell/write-model declarations. The S44bg gate pins primitive
(`61edb162...067c`) and test (`877f07b1...d0b`) semantic digests, the retained
HTTP regression digest (`381c06a2...3cb`), six canonical references for each
input type, 22 exact helper call sites, parser/helper/import binding-write
safety, two exact route wirings, one reachable registrar, 34 fail-closed
wiring fixtures, and executed evidence for all ten direct tests plus the HTTP
regression.

Focused parser/route/write-model/model-primitive tests passed 56/56; Worker
verification passed 134/134 with 238 files / 3,443 tests; full tests passed 669
files / 6,109 tests; typecheck, lint, route-auth 138/138, object-auth 55/55,
side-effect policy 13/13, SAST/SARIF with zero findings or warnings, dependency
audit with zero vulnerabilities, SecOps provenance 30/30, Cloudflare deployment
contract 8/8, and a local production-config Wrangler dry-run passed. Staged
Gitleaks passed before the runtime commit. The scanner also exposed two exact
historical prose false positives: commit `603d67dd` classified the roadmap
finding, and post-commit verification then caught that classifier comment
recursively; commit `1387b302` neutralized the comment and classified only its
exact fingerprint. Final Semgrep, Gitleaks, and OSV Scanner evidence reports
zero blocked findings or vulnerabilities, while preserving ten explicit non-
fatal pre-existing TSX partial-parse warnings. The shell reached 25,993 lines
and the ratchet tightened from 26,300 to 26,000, with 590 functions, 257 top-
level type aliases, zero dead aliases, and zero classes.

Apart from the prerequisite invalid-vocabulary 503-to-400 correction, route/
response behavior, production feature flags, SQL, auth/session, tenant/RLS,
object authorization, transaction/mutation/evidence/audit ownership,
credentials, Cloudflare remote state, managed PostgreSQL, and production
deployment did not change. Managed PostgreSQL and live production evidence
remain pending; this is local/static refactor evidence, not production
readiness approval.

S44bh (`006625bd`) moved the generated-resource history `limit` query parser
into `generatedResourceHistoryQueryPrimitives.ts` (7 lines). The shell imports
the parser for the existing instructional-read registrar; generated-resource
SQL, `resource.generate` permission enforcement, PostgreSQL session authority,
tenant GUC/RLS, row projection, response mapping, transaction, evidence, and
audit ownership did not move. The provider-credential write parser was
deliberately not selected for this slice because its provider/modality
vocabularies are still shared with a separate read-query boundary; moving it
alone would duplicate canonical policy or combine unrelated ownership.

The missing-module RED test became six direct cases for the default 50 limit,
exact 1/100 bounds, whitespace and leading-zero normalization, duplicate,
blank, signed, decimal, exponent, non-numeric, out-of-range, and unsafe values,
plus ignored identity-shaped parameters. The declaration digest
(`2088e7f4...ddf0`) matches the pre-split shell exactly. The S44bh gate pins the
primitive (`1f3b9eb5...bd5b`) and test (`dee2f05b...d060`) semantic digests,
one exact bounded-integer helper call, parser/helper binding-write safety, one
exact route wiring, one reachable registrar, 17 fail-closed wiring fixtures,
and executed evidence for all six direct tests. It also pins and executes two
true app-integration tests: one proves the requested limit reaches the tenant-
scoped PostgreSQL read, and the other proves an invalid limit returns 400
before a PostgreSQL client opens. The pre-existing query-primitives gate now
proves the new real helper consumer instead of searching only the shell.

Focused primitive/query/route tests passed 18/18 and the retained app-
integration tests passed 2/2; Worker verification passed 135/135 with 239
files / 3,449 tests; full tests passed 670 files / 6,115 tests; typecheck, lint,
route-auth 138/138, object-auth 55/55, side-effect policy 13/13, SAST/SARIF with
zero findings or warnings, dependency audit with zero vulnerabilities, SecOps
provenance 30/30, Cloudflare deployment contract 8/8, staged Gitleaks, post-
commit Semgrep/Gitleaks/OSV Scanner, and a local production-config Wrangler
dry-run passed. The scanner retains ten explicit non-fatal pre-existing TSX
partial-parse warnings. The shell reached 25,988 lines under the unchanged
26,000-line ratchet, with 589 functions, 257 top-level type aliases, zero dead
aliases, and zero classes.

Route/response behavior, production feature flags, SQL, auth/session,
tenant/RLS, object authorization, transaction/mutation/evidence/audit
ownership, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not change. Managed PostgreSQL and live production
evidence remain pending; this is local/static refactor evidence, not production
readiness approval.

S44bl (`21569089`) moved the private seven-day due-date extension and seven
deterministic adoption-readiness projection functions into
`adoptionReadinessRuntimePrimitives.ts` (130 lines). The shell keeps milestone
updates, security-policy mutation, assignment/resource persistence, object
authorization, transaction boundaries, audit sealing, route wiring, feature
flags, and response assembly. Canonical session, request, generated-resource,
assignment, and classroom types remain owned by their existing modules.

Seven direct tests cover explicit/default notes, milestone inclusion, all
due-date branches, type/subject/label normalization and fallbacks including
absent and empty optional inputs, the exact deterministic resource/governance
payload, and input immutability. Three retained real Worker tests prove the
production-disabled-before-PostgreSQL path, tenant-scoped SERIALIZABLE/COMMIT
success with exact resource/governance/due-date/audit sinks, and rollback with
redacted failure behavior. The original module-not-found RED output was not
durably captured; an isolated `HEAD` archive replay after review reproduced the
intended `Cannot find module './adoptionReadinessRuntimePrimitives'` failure.
This replay is recorded as retrospective evidence and is not misrepresented as
the original timestamped RED run.

The 139th boundary pins module, direct-test, integration-test, and five
downstream consumer digests; resolved TypeScript declaration/import/call and
canonical type-owner evidence; canonical call arguments, result and return
sinks; governance and persistence sinks; and 31 source plus two executed-test
negative fixtures. Independent Sol Ultra review found and closed two P1
verifier gaps: fixtures could initially pass on unrelated digest drift, and
canonical wiring checks initially ran only against mutated fixtures. Every
source fixture now requires its intended structural failure code, canonical
sources execute the same wiring checks, and the final follow-up found no
remaining P0-P3 code issue.

Focused tests passed 996/996; Worker verification passed 139/139 with 244 files
/ 3,479 tests; full tests passed 676 files / 6,174 tests. Typecheck, lint with
zero warnings, route-auth 138/138, object-auth 55/55, side-effect policy 13/13
across 97 mutations, SAST/SARIF zero, dependency audit zero, SecOps provenance,
Semgrep/Gitleaks/OSV with no blocked findings, Cloudflare deployment 8/8, and a
local production-config Wrangler dry-run passed. The shell reached 25,659
verifier-counted lines under the tightened 25,700 ratchet, with 574 functions,
254 top-level type aliases, zero dead aliases, and zero classes. No credentials,
Cloudflare remote state, managed PostgreSQL, production deployment, or live
production evidence changed.

S44bi (`60311224`) moved the data-subject-request create parser, canonical
`DataSubjectRequestType`, canonical `WorkerDataSubjectRequestCreateInput`, and
the shared request-type predicate into
`dataSubjectRequestCreatePrimitives.ts` (110 lines). The shell imports only the
parser. `dataGovernanceWriteModel.ts` and `snapshotReadModel.ts` now consume the
same canonical vocabulary; unsupported persisted request types fail closed,
the write model rolls back, and snapshot hydration preserves its existing
authority error. DSR SQL, `data.manage` permission enforcement, PostgreSQL
session authority, tenant GUC/RLS, transaction, persistence, evidence, audit,
route, and response ownership did not move.

The missing-module RED test became eight direct parser cases covering the full
four-value vocabulary, normalization, optional reason behavior, exact field and
4,096-character body boundaries, malformed roots, unknown or identity-shaped
fields, JSON content type, and declared/actual body limits. A write-model
regression proves an unsupported persisted request type returns the controlled
operational-payload failure, rolls back, and writes neither operational evidence
nor audit. A separate snapshot test proves every canonical value hydrates and
unsupported values fail closed. The focused parser/route/consumer surface
passed 31/31 across four files.

The boundary gate pins all moved declaration digests, canonical ownership and
resolved-symbol consumers, exact factory/import manifests, route and registrar
reachability, 41 negative wiring fixtures, executed direct/consumer/integration
evidence, and the retained true Worker create/reject integration tests. An
independent Sol Ultra review found two verifier-evidence weaknesses: integration
tests were initially identified by spelling rather than the real Vitest symbol,
and Vitest module replacement detection did not initially follow aliases and
destructured methods. The fixes bind exact Vitest symbols/imports, scan all four
protected evidence files, propagate method identity through arbitrary simple
alias chains, and self-test no-op test wrappers plus direct, aliased,
destructured, and chained replacement calls. Two follow-up reviews confirmed
all P0-P3 findings closed.

Worker verification passed 136/136 with 241 files / 3,460 tests; full tests
passed 672 files / 6,126 tests; typecheck, lint, route-auth 138/138, object-auth
55/55, side-effect policy 13/13, SAST/SARIF with zero findings or warnings,
dependency audit with zero vulnerabilities, SecOps provenance 30/30,
Cloudflare deployment contract 8/8, staged Gitleaks, post-commit
Semgrep/Gitleaks/OSV Scanner, and a local production-config Wrangler dry-run
passed. The scanner retains ten explicit non-fatal pre-existing TSX
partial-parse warnings. The shell reached 25,890 lines and the monotonic ratchet
tightened from 26,000 to 25,900, with 586 functions, 255 top-level type aliases,
zero dead aliases, and zero classes.

Route/response behavior, production feature flags, SQL, auth/session,
tenant/RLS, object authorization, transaction/persistence/evidence/audit
ownership, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not change. Managed PostgreSQL and live production
evidence remain pending; this is local/static refactor evidence, not production
readiness approval.

S44bj (`84faf899`) moved the curriculum-standard create/update request parser,
canonical `WorkerCurriculumStandardInput`, private bounded-text helper, shared
code normalizer, and seven-subject vocabulary into
`curriculumStandardPrimitives.ts` (114 lines). The shell imports the parser and
normalizer. `curriculumWriteModel.ts` type-imports and re-exports the canonical
input while curriculum SQL, `curriculum.manage` permission enforcement,
PostgreSQL session authority, tenant GUC/RLS, transaction, mutation, evidence,
audit, route, and response ownership remain unchanged.

The missing-module RED test became seven direct cases covering the complete
subject vocabulary, normalization, optional strand behavior, exact field and
8,192-character body boundaries, control characters, malformed roots, unknown
or identity-shaped fields, JSON content type, and declared/actual body limits.
Four retained production-app integration tests prove invalid create/update
bodies stop before PostgreSQL and valid create/update requests retain their
Hyperdrive and sealed-audit behavior.

The boundary gate pins five declaration digests, module/test/integration
digests, ten canonical type references, exact six write-model use sites, helper
and vocabulary call counts, binding-write safety, exact normalizer injection,
one reachable registrar, 17 route-wiring negative fixtures, seven executed
direct tests, four executed integration tests, and four real
`createApiWorkerApp` symbol calls. Independent Sol Ultra review found one P3:
the write-model type re-export was initially protected by source text rather
than a resolved TypeScript symbol. The final gate requires one top-level
type-only export that resolves to the canonical declaration, pins exactly ten
canonical references, and proves commented-out and aliased exports fail. The
follow-up review confirmed the finding closed and no P0-P3 remained.

Worker verification passed 137/137 with 242 files / 3,467 tests; full tests
passed 673 files / 6,133 tests; typecheck, lint, route-auth 138/138, object-auth
55/55 across 19 object surfaces, side-effect policy 13/13 across 97 mutating
routes, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
staged security scanning with zero blocked findings or vulnerabilities, and a
local production-config Wrangler dry-run passed. The scanner retains ten
explicit non-fatal pre-existing TSX partial-parse warnings. The shell reached
25,785 lines and the monotonic ratchet tightened from 25,900 to 25,800, with
583 functions, 254 top-level type aliases, zero dead aliases, and zero classes.

S44bk (`706e4868`) moved the procurement-specific managed-storage evidence and
recommended-action projections into
`procurementStorageServicePrimitives.ts` (24 lines). The shell retains
`buildProcurementReadinessPacket` and imports the two canonical helpers; no
route, SQL, permission, session, tenant GUC/RLS, transaction, persistence,
audit, feature-flag, or response-envelope owner moved.

Five direct tests cover the default two-item evidence limit, explicit zero,
positive, and negative slice limits, source-array immutability, absent storage,
first-match behavior, operational action suppression, explicit degraded action,
and fallback action text. The retained production-app procurement test now
executes both paths through Hyperdrive and PostgreSQL session authority: a
degraded `svc_storage` path proves score 84, exact action, the first two
prefixed ledger entries, and third-entry omission; a separate ready client
preserves score 100 and all evidence items ready.

The boundary gate pins both helper declarations, module and direct-test
semantic digests, the full production-app test call, exact TypeScript export /
import / call ownership, exact response sink and returned-packet symbols, the
complete allowed `evidenceItems` reference manifest, and normalized AST digests
for both `buildProcurementReadinessPacket` and
`readPolicyReadinessEvidencePacketsInTransaction`. Thirty-two deliberately
invalid fixtures cover wrong arguments/results/functions, nested or unreachable
calls, aliases, extra references, static and dynamically composed module
access, detached or conditional returns, nested early returns, spread/computed
return overrides, and direct/aliased collection mutation. Independent Sol Ultra
review iterations identified the missing sink, return-chain, module-path,
override, collection-mutation, callback-alias, and downstream-consumer proofs;
each was closed before the final independent review reported no remaining
P0-P3 finding.

Worker verification passed 138/138 with 243 files / 3,472 tests; full tests
passed 675 files / 6,167 tests; typecheck, lint, route-auth 138/138, object-auth
55/55 across 19 object surfaces, side-effect policy 13/13 across 97 mutating
routes, SAST/SARIF with zero findings or warnings, dependency audit with zero
vulnerabilities, SecOps provenance 30/30, Cloudflare deployment contract 8/8,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, and the
local production-config Wrangler dry-run passed. The scanner retains ten
explicit non-fatal pre-existing TSX partial-parse warnings. The shell reached
25,770 verifier-counted lines under the unchanged 25,800 monotonic ratchet,
with 581 functions, 254 top-level type aliases, zero dead aliases, and zero
classes. No credentials, Cloudflare remote state, production deployment,
managed PostgreSQL, or live production evidence changed; this remains
local/static refactor evidence, not production approval.

### S44bl pre-implementation acceptance matrix — adoption-readiness runtime primitives

S44bl owns one complete deterministic adoption-readiness projection boundary,
not isolated one-line helpers. The private seven-day due-date extension
constant and these seven functions move together into
`adoptionReadinessRuntimePrimitives.ts`:

- `defaultWorkerAdoptionReadinessNote`;
- `workerAdoptionReadinessMilestoneIds`;
- `workerAdoptionAssignmentDueAt`;
- `workerResourceTypeLabel`;
- `workerAdoptionResourceType`;
- `workerAdoptionResourceSubject`;
- `buildWorkerAdoptionAssignmentResource`.

Canonical types stay owned by their existing modules: session authority by
`sessionAuthority.ts`, adoption request input by
`adoptionReadinessHardeningPrimitives.ts`, generated resources by
`approvalSubmissionPrimitives.ts`, and assignment/classroom records by
`assignmentWriteModel.ts`. S44bl may type-import those owners but must not
create compatible duplicate domain types. The shell keeps milestone updates,
security-policy mutation, resource persistence, assignment preparation,
transaction boundaries, route wiring, and response assembly.

The complete consumer graph is fixed before extraction. The default note is
injected once into `createLaunchReadinessWriteModel`; milestone IDs are consumed
once by `completeAdoptionReadinessMilestonesInTransaction`; resource building
is consumed once by
`adoptionReadinessResourceForAssignmentInTransaction`; due-date selection is
consumed once by `prepareWorkerAdoptionAssignment`; and the resource type,
subject, and label helpers are private calls inside the canonical builder. No
callback, mutable alias, collection mutation, alternate loader, or second
response/persistence sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- auth/session: applicable only to the established authority `userName` used
  in the default audit note; authority creation and permission checks stay put;
- tenant GUC/RLS, object authorization, SQL, transaction, audit sealing,
  idempotency, persistence, and response envelope: no owner moves; retained
  Worker tests must still prove the same tenant-scoped transaction, COMMIT and
  ROLLBACK behavior, audit actions, and persisted assignment/resource sink;
- webhook replay: not applicable because this path is an authenticated HTTP
  command and consumes no provider event;
- AI governance: applicable to the deterministic resource's complete existing
  governance payload, teacher note, safety notice, provenance, and review flag;
  no model/provider call or AI policy/evaluation owner moves;
- observability and privacy: the functions emit no logs or secrets; the existing
  authority display name remains bounded to the same persisted default note;
- feature flag and fail-closed posture: route-disabled behavior must still stop
  before PostgreSQL, while assignment-persistence failure must still roll back
  without exposing connection details.

Direct tests must cover custom/default notes, milestone inclusion/exclusion,
future/equal/past/invalid due dates, resource-type and subject normalization and
fallbacks, label formatting/fallback, complete deterministic resource and
governance payloads, and input immutability. Retained real Worker integration
must cover disabled production configuration, the successful tenant-scoped
transaction including exact persisted resource/governance/due-date evidence,
and rollback/redaction on assignment persistence failure.

The 139th verifier boundary must use TypeScript AST/TypeChecker ownership for
all seven exports, the one exact static shell import, all direct and private
calls, and canonical type-only imports. It must pin semantic module/direct-test
digests plus the downstream transaction-consumer AST digests; reject duplicate
shell declarations, missing/extra/aliased/namespace imports, dynamic or CommonJS
module access, imported-binding writes, wrong arguments/results/call counts,
helper substitution, detached or alternate return values, downstream consumer
drift, and comment-only test evidence; and execute deliberately invalid fixtures
for each category. The expected shell reduction is roughly one hundred net
lines, so the measured result must lower the 25,800 ratchet to the next valid
hundred-line ceiling without ever raising it.

Route/response behavior, production feature flags, SQL, auth/session,
tenant/RLS, object authorization, transaction/mutation/evidence/audit
ownership, credentials, Cloudflare remote state, managed PostgreSQL, and
production deployment did not change. Managed PostgreSQL and live production
evidence remain pending; this is local/static refactor evidence, not production
readiness approval.

### S44bm pre-implementation acceptance matrix — LMS sync run runtime primitives

S44bm owns the complete deterministic LMS sync-run, audit-metadata, and actor-
scope boundary shared by the existing LMS write model and inline readiness
transaction helpers. The private
`workerHasTenantWideAssignmentLmsSyncRole` helper and these seven functions
move together into `lmsSyncRunRuntimePrimitives.ts`:

- `assertAssignmentLmsSyncActorScope`;
- `createWorkerAssignmentLmsSyncRun`;
- `assignmentLmsSyncedAuditMetadata`;
- `applyWorkerRetriedLmsSyncRun`;
- `assignmentLmsSyncRetryAuditMetadata`;
- `defaultWorkerLmsReadinessNote`;
- `lmsReadinessHardenedAuditMetadata`.

Canonical session authority stays owned by `sessionAuthority.ts`; assignment,
classroom, and LMS-integration records stay owned by `assignmentWriteModel.ts`;
the sync-run contract stays owned by `lmsSyncWriteModel.ts`; and the canonical
authorization error factory stays owned by `assignmentDeliveryPrimitives.ts`.
S44bm may type-import those owners but must not duplicate their shapes. The
shared assignment-state projections `applyAssignmentLmsSync` and
`assignmentLmsSyncSettings`, their delivery-readiness/rubric dependencies, all
SQL, PostgreSQL row mappers, integration lookup, transaction orchestration,
operational-record persistence, audit append calls, route wiring, and response
assembly explicitly remain outside this slice.

The consumer graph is fixed before extraction. Actor scope is called once in
each inline retry/sync transaction helper and injected once into
`createLmsSyncWriteModel`; sync-run creation is called once by the inline sync
helper and injected once; retry projection is called once by the inline retry
helper and injected once; the two per-action audit metadata functions are each
called once inline and injected once; the default note and readiness summary
are each called once inside `hardenLmsReadinessInTransaction`. The private role
predicate is called only by the canonical actor-scope assertion. No alias,
callback wrapper, imported-binding write, alternate module loader, detached
result, duplicate call, or second persistence/response sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- auth/session and object authorization: applicable because the moved assertion
  preserves tenant-wide owner/school-admin/curriculum-lead access, permits a
  teacher only for their own classroom, and keeps the exact controlled 403
  denial for every other teacher; session creation and permission lookup stay;
- tenant GUC/RLS, SQL, SERIALIZABLE transaction, operational-record integrity,
  persistence, audit append order, and response envelope: no owner moves;
  retained Worker tests must still prove tenant context, COMMIT, rollback, and
  sealed audit/queue records;
- idempotency and external side effects: route policy and existing write-model
  transaction boundaries stay unchanged; the moved functions perform no
  network/provider call and must not create a second effect path;
- webhook replay and AI governance: not applicable because these authenticated
  LMS commands consume no provider webhook and produce no AI generation;
- observability and privacy: the functions emit no logs; established authority,
  integration, assignment, and classroom identifiers/names remain limited to
  the same run and audit payload fields;
- feature flags and fail-closed production posture: disabled routes must still
  stop before PostgreSQL, disconnected/not-owned resources must still deny,
  and persistence failures must still roll back with redacted responses.

Direct tests must cover all three tenant-wide roles, same-teacher access,
cross-teacher denial, exact first-attempt run construction with a controlled UUID
suffix, exact retry projection including removal of stale error/retry fields,
source immutability, per-sync/retry/readiness audit metadata, and default-note
identity. Retained Worker integration must cover cross-classroom denial, normal
assignment sync, normal retry, readiness disabled in production, serializable
readiness success, and rollback/redaction on persistence failure.

The 140th verifier boundary must use TypeScript AST/TypeChecker ownership for
the seven exports, private predicate, one exact static shell import, all inline
calls, and all five `createLmsSyncWriteModel` injections. It must pin semantic
module/direct-test digests and the complete inline retry, sync, hardening, and
factory consumer AST digests; execute the direct and retained tests; and require
structural failure codes for deliberately invalid fixtures covering missing/
extra/aliased exports and imports, duplicate declarations, namespace/dynamic/
CommonJS access, canonical type-owner drift, imported-binding writes, role or
teacher-scope drift, wrong run fields/attempt/UUID result, stale retry-field
retention, wrong audit/note fields, missing/extra calls, detached results,
factory injection drift, consumer drift, and comment-only evidence. The measured
shell reduction must lower the 25,700 ratchet to the next valid hundred-line
ceiling without raising it.

Route behavior, SQL, session/tenant/RLS, transaction, idempotency, operational-
record integrity, persistence/audit ordering, response shape, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment must not
change. This remains local/static refactor evidence, not production approval.

S44bm (`34293848`) moved the private tenant-wide-role predicate and seven
deterministic LMS sync-run, actor-scope, audit-metadata, retry, readiness-note,
and readiness-summary functions into `lmsSyncRunRuntimePrimitives.ts` (138
lines). Canonical session, assignment, classroom, integration, sync-run, and
authorization-error types remain with their established owners. SQL,
PostgreSQL row mapping, tenant GUC/RLS, SERIALIZABLE transaction orchestration,
object lookup, operational-record persistence, audit append order, route
wiring, feature flags, rollback/redaction, and response ownership remain in
the shell or existing write model.

The missing-module RED test was captured before implementation. Seven direct
tests cover all tenant-wide roles, same-teacher access, cross-teacher denial,
exact first-attempt construction, retry projection with stale error/retry
fields removed, input immutability, all audit/readiness metadata, and default
note identity. Six retained Worker integrations cover cross-classroom denial,
normal sync, normal retry, production-disabled readiness before PostgreSQL,
tenant-scoped SERIALIZABLE readiness success, and rollback with redacted
failure output.

The 140th Worker boundary is implemented in the dedicated
`checks/lms-sync-run-runtime.mjs` verifier module. It pins semantic module and
direct-test digests, complete inline retry/sync/readiness and factory-consumer
digests, resolved TypeScript declaration/reference/type ownership across every
non-test Cloudflare source, one canonical static shell import, exact calls and
five factory injections, imported-binding immutability, real Vitest symbol and
suite ancestry, and static/dynamic/CommonJS loader exclusion. Thirty-two
source fixtures and five test-evidence fixtures each require their intended
structural failure code. Independent Sol Ultra review found and closed full-
program consumer, Vitest-spoof, dynamic-loader alias/split-path, and stale-
retry-fixture gaps; final follow-up found no remaining P0-P3 issue.

Final local verification passed focused tests 1,069/1,069, Worker 140/140 with
245 files / 3,486 tests, full repo 677 files / 6,181 tests, typecheck, lint with
zero warnings, route-auth 138/138, object-auth 55/55, side-effect policy 13/13
across 97 mutations, SAST/SARIF zero, dependency audit zero, SecOps provenance,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, Cloudflare
deployment 8/8, and a local production-config Wrangler dry-run. Ten explicit
non-fatal pre-existing TSX partial-parse warnings remain. The shell reached
25,542 verifier-counted lines under the tightened 25,600 ratchet, with 566
functions, 254 top-level type aliases, zero dead aliases, and zero classes. No
credentials, Cloudflare remote state, managed PostgreSQL, production
deployment, or live production evidence changed.

### S44bn pre-implementation acceptance matrix — LMS sync-run hydration and queue projection

S44bn owns one complete deterministic persistence-to-domain projection
boundary for LMS sync runs. The private status/default normalizers, shared
status set, query-row adapter, digest-bearing operational-row adapter, run
hydrator, and queue-summary projector move together into
`lmsSyncRunHydrationPrimitives.ts`:

- `lmsSyncRunStatuses`;
- `lmsSyncRunRowFromQueryRow`;
- `lmsSyncRunOperationalRowFromQueryRow`;
- `lmsSyncRunFromRow`;
- `buildLmsSyncQueueSummary`.

The private `lmsSyncRunStatus` and `positiveInteger` helpers move with those
exports and remain private. Canonical `LmsSyncRunStatus`, `LmsSyncRun`,
`LmsSyncRunRow`, and `OperationalRecordDigestRow` ownership stays in
`lmsSyncWriteModel.ts`; the shell and new module must type-import those owners
instead of retaining duplicate declarations. `QueryResultRow` ownership stays
with the `pg` type surface, while Worker client/transaction ownership stays in
`postgresTransaction.ts`. SQL, the operational-record digest assertion,
secret-field rejection, retry eligibility, authorization-error construction,
tenant/RLS transaction orchestration, persistence, audit, route, and response
ownership explicitly remain outside this slice.

The consumer graph is fixed before extraction. The operational-row adapter
must call the base row adapter exactly once. The retry validator must consume
the canonical status set and run hydrator exactly once each. The inline LMS
queue transaction must consume the base row adapter, run hydrator, and summary
projector once each. `createLmsSyncWriteModel` must receive the operational-row
adapter once. `createQueueReadModel` must receive the base row adapter, run
hydrator, and summary projector once each. No duplicate declaration, alias,
wrapper, namespace access, alternate loader, imported-binding write, detached
result, second projection path, or second persistence/response sink is
permitted.

Enterprise control classification for this behavior-preserving slice:

- auth/session and object authorization: no owner moves; queue reads still
  require `assignment.lms_sync`, and retry writes retain the established
  assignment/classroom actor-scope checks;
- tenant GUC/RLS, SQL, transaction, and DB integrity: no owner moves; queue
  reads retain tenant `set_config` before authorization/query, retry retains
  row locking and the payload-digest assertion before hydration, and every
  failure retains rollback;
- idempotency and external side effects: route policy and write-model mutation
  order remain unchanged; these projections perform no provider/network call;
- webhook replay and AI governance: not applicable because the boundary
  hydrates authenticated LMS state and emits no webhook or AI generation;
- observability and privacy: no log is added, tenant identity remains supplied
  by the authoritative transaction rather than accepted from payload, secret-
  field rejection stays before retry hydration, and connection strings/raw
  payloads remain absent from responses;
- feature flags and fail-closed production posture: disabled routes still stop
  before PostgreSQL, unsupported statuses still default only on read views,
  retry validation still rejects malformed/digest-invalid/non-retryable rows,
  and persistence/read failures still return controlled redacted responses.

Direct tests must cover query-row normalization and immutable input, digest-row
field normalization, exact valid hydration, every default/fallback branch
including controlled clock fallback, positive attempt/max-attempt normalization,
tenant authority overriding payload tenant identity, queue sorting/tie-breaks,
all status/retryable counts, empty queues, and source-array immutability.
Retained tests must cover the queue read-model transaction event order and
exact dependency sinks, production-disabled-before-DB queue access, real
tenant-scoped Hyperdrive queue projection, queue rollback/redaction, retry
digest rejection, retry success with sealed queue/audit records, and retry
rollback/redaction.

The 141st verifier boundary must run from a dedicated check module and use the
TypeScript TypeChecker across every non-test Cloudflare source. It must prove
the five exports and two private helpers have one owner, the shell has one
static import and no duplicate LMS type declarations, every canonical type
resolves to `lmsSyncWriteModel.ts`, and every call/factory injection matches
the fixed graph. It must pin normalized semantic digests for the module,
direct test, retry validator, inline queue transaction, and both model
factories; reject imported-binding writes and static/dynamic/CommonJS alternate
access; bind assertions to real Vitest symbols and suite ancestry; execute the
direct and retained evidence; and require intended structural failure codes
for deliberately invalid source/test fixtures covering missing/extra/aliased
exports or imports, duplicate/private-helper drift, canonical type-owner drift,
status/default/tenant/timestamp/sort/count/immutability drift, adapter call
drift, retry or queue consumer drift, factory injection drift, loader aliases
or split computed paths, binding mutation, comment-only evidence, fake Vitest
symbols, and skipped/conditional/unreachable assertions.

The measured shell reduction must tighten the 25,600 ratchet to the next valid
hundred-line ceiling without raising it. Route behavior, SQL, auth/session,
tenant/RLS, object authorization, operational-record integrity, secret
rejection, transaction/mutation/audit order, response shape, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment must not
change. This remains local/static refactor evidence, not production approval.

S44bn (`9bf25491`) moved the LMS status vocabulary, private status and positive-
integer normalizers, query-row and digest-row adapters, run hydrator, and queue-
summary projector into `lmsSyncRunHydrationPrimitives.ts` (111 lines). The
shell now type-imports canonical LMS run/status/row contracts from
`lmsSyncWriteModel.ts`; the new module type-imports those same owners and the
`pg` query-row contract. SQL, operational-record digest validation, secret-
field rejection, retry eligibility, tenant GUC/RLS, authorization, transaction,
persistence, audit, feature-flag, rollback/redaction, route, and response
ownership did not move.

The missing-module RED test was captured before implementation. Seven direct
tests cover valid and invalid row normalization, digest metadata and null
fallbacks, every hydrated field, authoritative tenant replacement, payload-
status/row-status/default status branches, timestamp and positive-integer
fallbacks, exact status vocabulary, deterministic time/tie sorting, all queue
counts, empty queues, and source immutability. Seven retained Worker
integrations cover production-disabled and proofless pre-DB denial, tenant-
scoped Hyperdrive queue projection, queue rollback/redaction, retry digest
rejection, retry success with sealed queue/audit records, and retry
rollback/redaction.

The dedicated 141st boundary pins module/private-helper/consumer/factory/test
AST digests, exact canonical imports and type owners, whole-program TypeChecker
references, one static module access, imported-binding immutability, parse-clean
fixtures, real Vitest symbols, exact assertion counts, top-level suite
placement, assertion reachability, and executed evidence. Twenty-eight source
fixtures plus nine test-evidence fixtures each prove their intended structural
failure. Independent Sol Ultra review found and closed four verifier gaps
(assertion reachability, element-access module replacement, a parser-recovery
queue fixture, and missing source-array mutation evidence) plus two direct-test
branch gaps (row-status fallback and invalid digest metadata). Final follow-up
found no remaining P0-P3 issue and independently confirmed AST parity.

Final local verification passed focused tests 1,074/1,074, Worker 141/141 with
246 files / 3,493 tests, full repo 678 files / 6,188 tests, typecheck, lint with
zero warnings, route-auth 138/138, object-auth 55/55, side-effect policy 13/13
across 97 mutations, SAST/SARIF zero, dependency audit zero, SecOps provenance,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, Cloudflare
deployment 8/8, and a local production-config Wrangler dry-run. Ten explicit
non-fatal pre-existing TSX partial-parse warnings remain. The shell reached
25,434 verifier-counted lines under the tightened 25,500 ratchet, with 560
functions, 251 top-level type aliases, zero dead aliases, and zero classes. No
credentials, Cloudflare remote state, managed PostgreSQL, production
deployment, or live production evidence changed.

### S44bo pre-implementation acceptance matrix — operational-record integrity and persistence

S44bo owns the complete shared PostgreSQL operational-record integrity and
upsert boundary. The inline payload-integrity version, digest assertion,
operational-record write contract, deterministic database-id helper, secret-
field policy, upsert SQL, and upsert function move together into
`operationalRecordPersistence.ts`. The module exports:

- `operationalRecordPayloadIntegrityVersion`;
- `workerOperationalRecordUpsertSql`;
- `assertOperationalRecordPayloadDigest`;
- `upsertWorkerOperationalRecord`;
- canonical `OperationalRecordDigestRow` and `WorkerOperationalRecordWrite`
  contracts for the shared shell boundary.

The database-id helper, authorization-error helper, and secret-field assertion
remain private. Canonical digest generation stays in `cryptoPrimitives.ts`;
secret traversal stays in `aiOutboxEventPrimitives.ts`; Worker PostgreSQL client
ownership stays in `postgresTransaction.ts`; legacy-id-to-UUID ownership stays
in `requestPrimitives.ts`; and the canonical authorization error stays in
`workerErrors.ts`. Domain write models may retain their narrower structural
input contracts, but the shell must remove its duplicate shared types and use
the new canonical exports.

The complete consumer graph is fixed before extraction. Every existing shell
digest assertion call and every dependency injection must resolve to the one
imported assertion. Every inline operational-record write and every write-model
factory injection must resolve to the one imported upsert. No local wrapper,
duplicate SQL, duplicate integrity version, alias, namespace access, alternate
loader, imported-binding write, second digest implementation, or second upsert
path is permitted. `launchReadinessWriteModel.ts` retains its separately scoped
internal upsert implementation and SQL because that factory owns its own DB
boundary; S44bo must neither redirect nor duplicate that module-private path.

Enterprise control classification:

- auth/session and object authorization: no owner moves; callers must still
  authorize and resolve live objects before constructing operational records;
- tenant GUC/RLS and DB behavior: callers retain transaction and tenant
  `set_config`; the shared service must bind the caller-provided tenant UUID,
  keep the exact 18-parameter SQL order, deterministic record id, conflict
  update semantics, digest, and integrity version;
- idempotency/external effects: no route policy or provider call moves; the DB
  upsert remains inside each caller's existing transaction and cannot become a
  second side-effect path;
- webhook replay and AI governance: applicable only through existing callers;
  their replay/evaluation order remains outside this module and unchanged;
- observability/privacy: nested secret-like fields must fail before any query;
  the sole existing boolean `webhookSecretConfigured` exception is permitted
  only for `idp_directory_sync_job`, stripped before recursive inspection, and
  persisted unchanged as the non-secret configuration flag;
- fail-closed production posture: unsupported integrity versions, missing or
  mismatched digests, invalid exception flags, secret-bearing payloads, digest
  failures, UUID failures, and query failures must reject without fallback or
  alternate persistence.

Direct tests must cover valid digest verification, unsupported version, missing
digest, mismatched digest, exact normal and optional/default upsert parameters,
deterministic database id and SHA-256 value, query/digest rejection propagation,
nested secret rejection before DB, the valid IdP boolean exception, invalid
IdP exception types, and forbidden remaining IdP secret fields. Retained Worker
and write-model tests must prove at least one digest-invalid rollback, one
secret-bearing pre-query denial, normal LMS queue persistence/audit, one AI or
governance operational-record write, and persistence-failure rollback/redaction.

The 142nd verifier boundary must run from a dedicated check module. It must pin
module, private helper, SQL, consumer, factory, direct-test, and retained-test
semantic digests; use the TypeScript TypeChecker across every non-test
Cloudflare source for exact export/type ownership and all references; enforce
one static shell import and exclude aliases/dynamic/CommonJS loaders and
binding writes; prove the exact SQL column/value/conflict-update contract and
18-parameter argument order; bind test evidence to real Vitest symbols, exact
assertion counts, top-level suite placement and reachable assertions; execute
all evidence; and require intended structural failure codes for parse-clean
negative fixtures covering export/import/type drift, SQL column/value/update
drift, tenant/id/type/status/title/optional-field/ordering drift, digest or
version drift, secret-policy broadening, invalid exception acceptance, query-
before-validation, detached/unawaited digest/query results, consumer/factory
drift, duplicate ownership, loader aliases/split paths, binding mutation,
comment-only/fake/skipped/conditional/unreachable tests, and stale reports.

The shell reduction must tighten the 25,500 ratchet to the next valid hundred-
line ceiling without raising it. Route/response behavior, auth/session,
tenant/RLS, object authorization, transaction boundaries, idempotency, webhook
replay, AI governance, audit ordering, credentials, Cloudflare remote state,
managed PostgreSQL, and production deployment must not change. This remains
local/static refactor evidence, not production approval.

S44bo (`ca596e7c`) moved the payload-integrity version, exact 18-parameter
upsert SQL, canonical digest-row and write contracts, deterministic database-id
helper, secret-field policy, digest assertion, and shared operational-record
upsert into `operationalRecordPersistence.ts` (142 lines). The shell imports
the two canonical types and the assertion/upsert services. Every caller keeps
its existing permission/session and object authorization, tenant GUC/RLS,
transaction and row-locking boundary, idempotency or replay order, AI
governance, audit sequencing, feature flag, rollback/redaction, route, and
response ownership. The IdP exception remains limited to the boolean
`webhookSecretConfigured` field for `idp_directory_sync_job`; all other nested
secret-like fields fail before PostgreSQL.

The missing-module RED run failed as intended before implementation. Nine
direct tests cover authoritative/missing/mismatched digest behavior, literal
UUID and SHA-256 values for full/default writes, all 18 normal and optional
parameters, input immutability, nested-secret pre-query denial, the exact IdP
boolean exception and unchanged payload slot, non-IdP denial, digest failure
before query, and query-failure propagation. Five retained Worker integrations
prove governance persistence, invalid-digest rollback, normal LMS queue/audit
persistence, assignment rollback, and raw-webhook-secret exclusion.

The dedicated 142nd boundary pins module, private helper, type, SQL, every
direct consumer and all 16 factory-call semantic digests; exact canonical
imports and whole-program TypeChecker ownership/reference counts; one static
module access; exact 18-argument order; secret-before-query ordering; and real
Vitest symbols, assertion counts, reachability, executed evidence, and report
freshness. Fifty-two source plus eleven test/whole-program fixtures (63 total)
prove intended failures for type/field/order/SQL/secret drift, same-reference
consumer or factory drift, duplicate owners, computed loader aliases, binding
mutation, query-before-validation, unreachable or conditional-loop evidence,
and stale reports. Sol Ultra review found and closed whole-program loader,
reachability, direct-proof, fixture, consumer/factory digest, type-shape,
binding-mutation, true report-freshness, and SQL-occurrence gaps; final review
reported no remaining P0-P3 and independently confirmed runtime AST parity.

Final local verification passed direct tests 9/9, retained integrations 5/5,
Worker 142/142 with 247 files / 3,502 tests, full repo 679 files / 6,197 tests,
typecheck, lint with zero warnings, route-auth 138/138, object-auth 55/55,
side-effect policy 13/13 across 97 mutations, SAST/SARIF zero, dependency audit
zero, SecOps provenance, Semgrep/Gitleaks/OSV with zero blocked findings or
vulnerabilities, Cloudflare deployment 8/8, and a local production-config
Wrangler dry-run. Ten explicit non-fatal pre-existing TSX partial-parse
warnings remain. The shell reached 25,299 verifier-counted lines under the
tightened 25,300 ratchet, with 555 functions, 249 top-level type aliases, zero
dead aliases, and zero classes. No credentials, Cloudflare remote state,
managed PostgreSQL, production deployment, or live production evidence
changed.

### S44bp pre-implementation acceptance matrix — template publish request boundary

S44bp owns one complete HTTP-request-to-domain-input boundary for template
publication. The exact publish body-key allowlist, three-value visibility
vocabulary, canonical `TemplateVisibility` and `WorkerTemplatePublishInput`
contracts, Worker authorization-error adapter, and
`templatePublishInputFromRequest` move together into
`templatePublishPrimitives.ts`. The body-key set and error factory remain
private; the module exports only the two canonical types,
`templateVisibilities`, and `templatePublishInputFromRequest`.

`templateWriteModel.ts` must type-import and re-export both canonical publish
contracts instead of retaining duplicate declarations. The shell must import
the canonical visibility type, vocabulary, and parser, remove its duplicate
type aliases, inline vocabulary declaration, parser, body-key set, and the four template-
only approval adapters (`assertApprovalSubmissionKeys`,
`approvalSubmissionText`, `approvalSubmissionId`, and
`approvalSubmissionOptionalId`). The existing
`approvalSubmissionInvalidRequest` plus
`approvalSubmissionInputFromRequest` wrapper remain in the shell because the
approval-submission route still requires the Worker-specific 400/code error
identity. The underlying general approval validators remain owned by
`approvalSubmissionPrimitives.ts`.

The complete consumer graph is fixed before extraction. The template publish
route registrar must receive the one imported parser. Template governance,
tenant-security-policy request parsing and row hydration, template-version
snapshot projection, and template-lineage projection must resolve to the one
imported visibility set/type with their current call arguments and fallbacks.
`templateWriteModel.ts` must resolve both input types to the new canonical
owner through type-only imports/re-exports. No shell wrapper, duplicate body-
key set, duplicate publish input contract, alternate vocabulary, namespace or
aliased access, computed/dynamic/CommonJS loader, imported-binding write, or
second parser/response sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- auth/session and object authorization remain in the publish route and write
  model; `template.publish`, DB-backed session authority, approval ownership,
  tenant-wide district visibility checks, and live object reauthorization do
  not move;
- tenant GUC/RLS, SQL, row locking, SERIALIZABLE transaction, policy decision,
  template persistence, operational evidence, sealed audit, and rollback stay
  in `templateWriteModel.ts` and its established dependencies;
- idempotency/rate limiting and external side effects keep their current route
  order; the parser performs no DB, provider, queue, or network side effect;
- webhook replay and AI governance are not owned by this parser and must not be
  introduced or bypassed;
- privacy and observability preserve the strict five-key allowlist, 4,096-byte
  declared/actual body ceilings, JSON content-type rule, safe-text/ID
  validation, generic `invalid_request_body` response identity, and pre-DB
  denial for secret/identity-shaped or unknown fields;
- production remains fail closed for oversized, malformed, non-object,
  missing, unknown-key, invalid-ID/text/visibility input, with no fallback
  object or permissive default.

Direct tests must cover the exact vocabulary, full valid input and trimmed
values, omitted/blank optional organization unit, every supported visibility,
declared and actual size ceilings, absent/accepted and invalid content types,
malformed JSON, arrays/null/empty roots, unknown/secret/identity-shaped keys,
missing required fields, invalid approval or organization-unit IDs, unsafe or
over/under-bound text, invalid visibility, exact
`WorkerAuthorizationError(400, "invalid_request_body")`, and request/input
immutability. Retained Worker integrations must prove production-disabled and
secret-shaped requests stop before PostgreSQL, permission/session denial stays
fail closed, valid tenant-scoped publication preserves approval/policy/
template/audit order, and persistence failure rolls back with redacted output.

The 143rd verifier boundary must live in a dedicated check module. It must pin
module/private-helper/type/vocabulary/parser, every retained visibility
consumer, route-registrar and template-write-model type-re-export semantic
digests; use the TypeScript TypeChecker across every non-test Cloudflare source
for exact canonical symbols, reference counts, type-only ownership, and one
static module access; prove the shell wrappers/types/set/parser are absent;
bind direct and retained tests to real Vitest symbols, exact assertion counts,
top-level suites, reachable assertions, executed evidence, and a report newer
than every source/test input; and require intended structural failure codes for
parse-clean negative fixtures covering export/import/type/vocabulary/body-key,
size/content-type/JSON/root/field/visibility/optional-field drift, permissive
fallbacks, error identity, route wiring, consumer/factory/type re-export,
duplicate ownership, aliases/loaders/binding mutation, fake/commented/mocked/
skipped/conditional/loop/unreachable tests, integration drift, and stale
reports.

The shell reduction must lower the 25,300 ratchet to the next valid hundred-
line ceiling and may never raise it. Route/response behavior, feature flags,
auth/session, tenant/RLS, object authorization, transaction/mutation/policy/
audit order, idempotency, rate limiting, credentials, Cloudflare remote state,
managed PostgreSQL, and production deployment must not change. This remains
local/static refactor evidence, not production approval.

S44bp (`0ea4da29`) moved the exact five-key publish allowlist, three-value
visibility vocabulary, canonical `TemplateVisibility` and
`WorkerTemplatePublishInput` contracts, private Worker error factory, and
`templatePublishInputFromRequest` into `templatePublishPrimitives.ts` (99
lines). `templateWriteModel.ts` now type-imports and re-exports the canonical
types while producing byte-identical runtime JavaScript. The shell imports the
parser, visibility set, and visibility type and removed five functions, two
type aliases, the local set, body-key set, and template-only approval adapters.
Route registration and all five retained visibility consumers keep their exact
normalized AST digests. Auth/session, `template.publish`, approval ownership,
tenant GUC/RLS, object reauthorization, SERIALIZABLE transaction/locking,
idempotency, rate limiting, policy, template persistence, operational evidence,
sealed audit, rollback/redaction, route, and response ownership did not move.

The missing-module RED is preserved in `5fd8d4ed`; acceptance ownership is
fixed by `99818f01` and `3128e01d`. Eight direct cases cover complete valid,
trimmed, absent/blank optional, every visibility, exact declared/actual size,
content-type, malformed/non-object/empty-root, unknown/secret/identity field,
missing/invalid ID, text minimum/maximum/unsafe, error identity, and
immutability behavior. Ten retained Worker integrations bind default-disabled,
secret-before-DB, DB-session, permission, rate-limit, duplicate-approval,
district-visibility, policy-denial, success-order, and rollback/redaction
contracts. The 143rd dedicated gate pins module/private/type/parser/consumer/
registrar/type-bridge/test digests, exact TypeChecker reference counts, all
allowed declaration owners, noncanonical export rejection, report freshness,
and execution evidence. Fifty source plus twelve test/whole-program negative
fixtures prove 62 intended failures; a separate recursive-loader stability
fixture proves cycle-safe analysis without false acceptance or crashes.
Dynamic import, CommonJS, `module.require`, `createRequire`, aliases, wrappers,
function/arrow/object/assignment loaders, destructured owners, and aliased
exports fail closed across every non-test Cloudflare source.

Independent Sol Ultra review iteratively found and closed loader-derivation,
interface/function/destructured owner, alternate export, assertion reachability,
integration-manifest, and recursive-analysis gaps, independently confirmed
runtime parity, and reported no remaining P0-P3 issue. Separate security commit
`40c0337c` allowlists only four immutable `commit:file:rule:line` Gitleaks
fingerprints for S44bo SHA-256 verifier manifests; the scanner reports 63
allowed historical false positives and zero blocked findings.

Final local verification passed focused tests 72/72 and independent publish
coverage 18/18, Worker 143/143 with 248 files / 3,510 tests, full repo 680 files
/ 6,205 tests, typecheck, zero-warning lint, route-auth 138/138, object-auth
55/55, side-effect policy 13/13 across 97 mutations, production config 94/94,
SAST/SARIF with zero findings/warnings/secrets, dependency audit with zero
vulnerabilities, SecOps provenance, Semgrep/Gitleaks/OSV with zero blocked
findings or vulnerabilities, Cloudflare deployment 8/8, and local production-
config Wrangler dry-run. Ten explicit non-fatal pre-existing TSX partial-parse
warnings remain. The shell is 25,199 verifier-counted lines under the tightened
25,200 ratchet, with 550 functions, 247 aliases, zero dead aliases, and zero
classes. No credentials, Cloudflare remote state, managed PostgreSQL,
production deployment, or live production evidence changed; this is
local/static refactor evidence, not production approval.

### S44bq pre-implementation acceptance matrix — template governance request boundary

S44bq owns one complete HTTP-request-to-domain-input boundary for template
governance updates. The exact seven-key body allowlist, lifecycle and
governance status vocabularies, canonical `TemplateLifecycleStatus`,
`TemplateGovernanceStatus`, and `WorkerTemplateGovernanceInput` contracts,
four optional-field validators, private Worker authorization-error factory,
and `templateGovernanceInputFromRequest` move together into
`templateGovernancePrimitives.ts`. The body-key set, error factory, and
optional text/identifier/tag/review-date validators remain private. The module
exports only the three canonical types, `templateLifecycleStatuses`,
`templateGovernanceStatuses`, and `templateGovernanceInputFromRequest`.

The new module must reuse `TemplateVisibility` and `templateVisibilities` from
the S44bp canonical owner, `templatePublishPrimitives.ts`; safe-text policy
from `approvalSubmissionPrimitives.ts`; record/timestamp/path validation from
`requestPrimitives.ts`; and exact `WorkerAuthorizationError` identity from
`workerErrors.ts`. It may not copy those contracts, regular expressions, or
helpers. `templateWriteModel.ts` must type-import and re-export all three
governance contracts. `assignmentWriteModel.ts` must type-import and re-export
the two canonical status types instead of retaining duplicate Worker
declarations. Its separate visibility declaration is not broadened into this
slice. `snapshotReadModel.ts` continues to consume the frontend enterprise
snapshot types and its private hydration vocabularies; that separate read-
model contract must be explicitly classified by the ownership gate rather
than mistaken for a second Worker request-contract owner.

The shell must import the parser, both status sets, and the two canonical
status types, then remove its duplicate status/input type declarations, both
local sets, all four optional validators, and the parser. The canonical input
type remains consumed by the new parser and the `templateWriteModel.ts` type-
only bridge; it must not become an unused shell import. The complete value
consumer graph is fixed before extraction: the governance route registrar
receives the one imported parser; `templateVersionSnapshotFromRecord` and
`templateLineageTemplateFromRow` retain their exact status-set arguments and
fail-closed error codes; the parser alone consumes both status sets plus the
canonical visibility set. Existing shell template projections retain their
canonical status types and exact fallbacks. No shell wrapper, duplicate body-
key set, alternate status vocabulary, namespace or aliased access, computed/
dynamic/CommonJS loader, imported-binding write, second parser, or second
route/response sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- auth/session and object authorization remain in
  `templateGovernanceWriteRoutes.ts` and `templateWriteModel.ts`;
  `template.publish`, DB-backed session authority, tenant-wide district
  promotion checks, organization-unit scope validation, and live template
  reauthorization do not move;
- tenant GUC/RLS, SQL, row locking, SERIALIZABLE transaction, template
  persistence, operational evidence, sealed audit, and rollback/redaction
  remain in the established write model and dependencies;
- app rate limiting, idempotency classification, and any external side-effect
  ordering remain unchanged; the parser performs no DB, provider, queue,
  webhook, or network side effect;
- webhook replay and AI governance are outside this parser boundary and may
  not be introduced, bypassed, or weakened;
- privacy and observability preserve the strict seven-key allowlist, 4,096-
  byte declared/actual body ceilings, JSON content-type rule, generic
  `invalid_request_body` identity, safe-text/path validation, canonical ISO
  timestamp normalization, and pre-PostgreSQL denial for secret- or identity-
  shaped unknown fields;
- production remains fail closed for oversized, malformed, non-object, empty,
  unknown-key, invalid status/visibility/identifier/text/date/tag input and
  for requests that contain no effective governance change. No permissive
  default, seed identity, or file-backed fallback is allowed.

Direct tests must cover both exact status vocabularies, every status and
visibility value, full trimmed input without request/source mutation, omitted/
null/blank optional fields, exact identifier/text/tag-count/tag-length/body
ceilings, absent/accepted/invalid content types, malformed JSON, arrays/null/
empty roots, unknown/secret/identity-shaped keys, invalid statuses,
visibility, IDs, safe text, timestamps, tag elements, and the no-effective-
change rejection. They must also prove exact
`WorkerAuthorizationError(400, "invalid_request_body")`, canonical timestamp
output, tag order/duplicates, and one `Request.text()` read. The seven retained
Worker integrations must bind default-disabled and invalid-body pre-DB denial,
DB-session and `template.publish` authorization, district promotion denial,
tenant-scoped Hyperdrive success with sealed audit, and persistence rollback
with redacted output. Existing route-module tests remain an additional guard
for Hyperdrive/config/tenant/path order and error redaction.

The 144th verifier boundary must live in a dedicated check module. It must pin
module/private-helper/type/vocabulary/parser declarations, imports/exports,
both shell status-set consumers, route registration, both write-model type
bridges, direct tests, retained integrations, and the handoff from the S44bp
visibility gate with normalized semantic digests. A whole-program TypeScript
TypeChecker pass across every non-test Cloudflare source must prove exact
canonical symbols, reference counts, type-only declaration/export owners,
allowed separate snapshot ownership, static module access, and binding
immutability. It must prove the shell copies are absent and bind real Vitest
symbols, exact assertion counts, top-level suites, reachable assertions,
executed evidence, and a report newer than every source/test input.

Parse-clean negative fixtures must cover export/import/type/set/body-key,
size/content-type/JSON/root/key/status/visibility/identifier/text/date/tag/
effective-change/error drift; helper export or duplicate owner; route/consumer/
type-bridge drift; permissive fallback; aliases, wrappers, dynamic import,
CommonJS, `module.require`, `createRequire`, binding mutation, fake/commented/
mocked/skipped/conditional/loop/unreachable test evidence, retained-
integration drift, recursive analysis, and genuinely stale reports. The S44bp
gate may transfer the governance parser's consumer digest to this new owner
and update exact visibility reference evidence, but must not drop its
canonical visibility, loader, ownership, or mutation protections.

The shell reduction must lower the current 25,200 ratchet to the next valid
hundred-line ceiling when the measured entrypoint permits it and may never
raise the gate. Route/response behavior, feature flags, auth/session,
tenant/RLS, object authorization, transaction/mutation/audit order,
idempotency, rate limiting, credentials, Cloudflare remote state, managed
PostgreSQL, and production deployment must not change. This remains local/
static refactor evidence, not production approval.

S44bq (`5dd56c6c`) moved the strict seven-key governance allowlist, lifecycle
and governance status vocabularies, canonical `TemplateLifecycleStatus`,
`TemplateGovernanceStatus`, and `WorkerTemplateGovernanceInput` contracts, four
private optional-field validators, private Worker error factory, and
`templateGovernanceInputFromRequest` into
`templateGovernancePrimitives.ts` (202 lines). The module reuses the S44bp
visibility owner plus shared safe-text, identifier, timestamp, record, and
Worker-error contracts. `templateWriteModel.ts` type-imports/re-exports all
three canonical governance contracts; `assignmentWriteModel.ts` does the same
for both status types. Both bridges produce byte-identical runtime JavaScript
against the pre-runtime `8bf397df` baseline. The shell imports the parser, two
status sets, and two status types, while removing five functions, three type
aliases, and both duplicate status sets. SQL, routes, auth/session,
`template.publish`, tenant GUC/RLS, live object reauthorization, SERIALIZABLE
transaction/locking, persistence, evidence, sealed audit, rollback/redaction,
rate limiting, idempotency, webhook replay, AI governance, and response
ownership did not move.

Acceptance ownership is preserved by `bb995ac1` and corrected by `8bf397df`;
the missing-module RED is preserved in `ac51720b`. Nine direct cases cover both
exact status vocabularies, every visibility, full trimmed input, request/source
immutability, omitted/null/blank optionals, exact identifier/text/tag/body
ceilings, content type, malformed/non-object/empty input, unknown/secret/
identity fields, invalid status/visibility/date/tag values, canonical timestamp
normalization, tag order and duplicates, exact error identity, and one body
read. Seven retained Worker integrations bind production default-denial,
invalid-body pre-DB rejection, DB-session and permission authority, district
promotion denial, tenant-scoped Hyperdrive success with sealed audit, and
rollback with redacted output. The focused governance/write-model/route set
passed 134/134 and the independent governance integration selection passed
7/7.

The 144th dedicated gate pins module/private/type/vocabulary/parser,
registrar, status consumers, both type bridges, direct tests, retained
integrations, and S44bp visibility handoff with normalized semantic digests.
Whole-program TypeScript TypeChecker evidence proves canonical symbol owners,
immutable imports, static access, and exact reference counts: parser 3,
governance set 5, lifecycle set 5, governance status type 17, lifecycle status
type 19, and governance input type 9. Seventy source plus twelve test/whole-
program negative fixtures prove 82 intended failures. Renamed and split/spread
semantic clones, permissive `Request.json()` parsers, namespace/default/import-
equals `createRequire`, dynamic/CommonJS loaders, duplicate owners, mutation,
fake or unreachable test evidence, integration drift, and stale reports fail
closed. Stability fixtures prove scalar status projections and unrelated nested
formatters do not become false positives. The S44bp handoff gate was also
hardened to 52 source plus twelve test/whole-program negative fixtures and the
same loader, semantic-clone, size-oracle, and false-positive protections.

Independent Sol Ultra review found and closed malformed size-oracle evidence,
namespace/default/import-equals loader gaps, renamed and composed semantic-
clone gaps, permissive request-parser detection, and two false-positive cases.
The reviewer independently reran focused tests, integrations, both gates and
model-bridge runtime comparisons, then reported `P0-P3 yok.` Separate security
commit `5e4dd3ba` permits only the immutable
`5dd56c6c:file:generic-api-key:93` history-scanner fingerprint for the S44bq
SHA-256 verifier manifest; it does not allow a file, path, rule, pattern, or
line range. Final local verification passed Worker 144/144 with 249 files /
3,519 tests, full repo 681
files / 6,214 tests, typecheck, zero-warning lint, route-auth 138/138,
object-auth 55/55, side-effect policy 13/13 across 97 mutations, production
config 94/94, SAST/SARIF with zero findings/warnings/secrets, dependency audit
with zero vulnerabilities, SecOps provenance, Semgrep/Gitleaks/OSV with zero
blocked findings or vulnerabilities, Cloudflare deployment 8/8, and local
production-config Wrangler dry-run. Ten explicit non-fatal pre-existing TSX
partial-parse warnings remain. The shell is 25,018 verifier-counted lines under
the tightened 25,100 ratchet, with 545 functions, 244 aliases, zero dead
aliases, and zero classes. No credentials, Cloudflare remote state, managed
PostgreSQL, production deployment, or live production evidence changed; this
is local/static refactor evidence, not production approval.

### S44br pre-implementation acceptance matrix — data-export creation request boundary

S44br owns the complete HTTP-request-to-domain-input boundary for
`POST /api/enterprise/data-governance/exports`. The exact four-key body
allowlist, four-value `DataExportScope`, two-value `DataExportFormat`, canonical
`WorkerDataExportCreateInput`, private scope/format/body-key vocabularies,
private invalid-request factory, and `dataExportCreateInputFromRequest` move
together into `dataExportCreatePrimitives.ts`. The module exports only the three
canonical types and the parser; its body-key and vocabulary sets remain
private because no external runtime consumer needs them.

The new module must reuse `assertNoOutboxSecretFields` from
`aiOutboxEventPrimitives.ts`, `isRecord` from `requestPrimitives.ts`,
`workerStudentIdentifier` from `studentIdentityPrimitives.ts`, and exact
`WorkerAuthorizationError` identity from `workerErrors.ts`. It may not copy
secret traversal, record validation, identifier policy, or error classes.
`dataGovernanceWriteModel.ts` must type-import and re-export all three canonical
contracts, remove its duplicate declarations, and retain byte-identical runtime
JavaScript. `snapshotReadModel.ts` continues to consume frontend snapshot
`DataExportScope`/`DataExportFormat` contracts and private hydration
vocabularies; the ownership gate must classify that read-model boundary
explicitly rather than treating it as a second Worker request-contract owner.

The shell must import only `dataExportCreateInputFromRequest`, remove its
duplicate scope/format/input declarations, both local vocabularies, the parser,
and the now-unused `workerStudentIdentifier` import. The route registrar must
retain one exact parser injection into
`registerWorkerDataExportCreateWriteRoutes`. No shell wrapper, duplicate key/
vocabulary collection, renamed semantic clone, namespace or aliased access,
computed/dynamic/CommonJS loader, imported-binding write, second parser, or
second route/response sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- route enablement, Hyperdrive cache posture, Hyperdrive binding, tenant-header
  validation, request id, 201 success envelope, authorization adaptation, and
  redacted 503 handling remain in `dataExportCreateWriteRoutes.ts`;
- DB-backed session authority, `data.manage`, app rate limiting, tenant GUC/RLS,
  SERIALIZABLE transaction, live student/organization-unit object
  reauthorization, export count/persistence, operational evidence, sealed
  audit, rollback, and redaction remain in `dataGovernanceWriteModel.ts` and its
  injected dependencies;
- idempotency/side-effect classification remains unchanged; the parser performs
  no DB, provider, queue, webhook, audit, or network side effect;
- webhook replay and AI governance are outside this parser boundary and may not
  be introduced, bypassed, or weakened;
- privacy preserves secret traversal before any PostgreSQL work, the strict
  four-key allowlist, generic `invalid_request_body` identity, 2,048-character
  declared/actual body ceilings, JSON content-type rule, and canonical bounded
  student/organization identifier policy;
- production remains fail closed for oversized, malformed, non-object, empty,
  unknown/secret/identity-shaped, invalid scope/format/identifier, cross-scope,
  or mutually conflicting student/organization input. Student and organization
  filters remain optional only for `students` scope and mutually exclusive.

Direct tests must cover every scope and format, full valid student and
organization-unit filters, tenant-wide students scope, omitted/null/blank
optionals, exact declared/actual body ceilings, absent/accepted/invalid content
types, malformed JSON, arrays/null/empty roots, unknown/secret/identity-shaped
keys, invalid scope/format/identifiers, filter use outside `students`, mutually
exclusive filters, exact `WorkerAuthorizationError(400,
"invalid_request_body")`, request/source immutability, and one `Request.text()`
read. The eleven retained Worker integrations must bind production default-
denial, invalid-body pre-DB denial, session and `data.manage` authority, rate-
limit ordering, revoked-session and spoofed-tenant denial, missing live student
scope denial, tenant-scoped Hyperdrive success with counts/sealed audit, and
both operational-record and audit rollback/redaction. Existing route-module and
write-model tests remain additional guards.

The 145th verifier boundary must live in a dedicated check module. It must pin
module/private/type/parser declarations, imports/exports, registrar wiring,
write-model type bridge, direct tests, retained integrations, and normalized
semantic digests. A whole-program TypeScript TypeChecker pass across every
non-test Cloudflare source must prove canonical symbols, exact reference
counts, type-only declaration/export ownership, allowed separate snapshot
read-model ownership, static module access, and binding immutability. It must
bind real Vitest symbols, exact assertion counts, top-level suites, reachable
assertions, executed evidence, and a report newer than every source/test input.

Parse-clean negative fixtures must cover export/import/type/body-key,
scope/format vocabulary, declared/actual size, content type, JSON/root/key,
secret traversal, identifier, cross-scope, mutual-exclusion, error, parser,
route, type-bridge, and permissive-fallback drift; private-helper export or
duplicate/renamed owner; aliases, wrappers, dynamic import, CommonJS,
`module.require`, namespace/default/import-equals `createRequire`, binding
mutation, split/spread semantic collections, permissive `Request.json()`
parsers, fake/commented/mocked/skipped/conditional/loop/unreachable test
evidence, retained-integration drift, recursive analysis, false-positive
stability, and genuinely stale reports.

The shell reduction must lower the current 25,100 ratchet to 25,000 when the
measured entrypoint permits it and may never raise the gate. Route/response
behavior, feature flags, auth/session, tenant/RLS, object authorization,
transaction/mutation/audit order, rate limiting, idempotency, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment must not
change. This remains local/static refactor evidence, not production approval.

S44br (`c88adea2`) moved the exact four-key request allowlist, four-value
`DataExportScope`, two-value `DataExportFormat`, canonical
`WorkerDataExportCreateInput`, private vocabularies/error factory, and
`dataExportCreateInputFromRequest` into
`cloudflare/api-worker/dataExportCreatePrimitives.ts` (104 lines). The module
reuses canonical secret traversal, record validation, bounded identifier, and
Worker-error owners. `dataGovernanceWriteModel.ts` type-imports and re-exports
all three canonical contracts while retaining byte-identical runtime JavaScript
against the pre-runtime `27e84faf` baseline. The shell imports only the parser
and removes its duplicate types, sets, implementation, and now-unused
`workerStudentIdentifier` import. Route registration, auth/session,
`data.manage`, tenant GUC/RLS, live student/organization-unit authorization,
SERIALIZABLE transaction/locking, persistence, operational evidence, sealed
audit, rollback/redaction, rate limiting, idempotency, webhook replay, AI
governance, and response ownership did not move.

Acceptance commit `8b1ad28a` fixed the complete boundary and enterprise-control
matrix before implementation; RED commit `27e84faf` preserved the intended
missing-module failure. Seven direct cases cover every scope/format, trimmed and
omitted/null/blank filters, exact declared/actual limits, content type, malformed
and non-object bodies, unknown/secret/identity keys, invalid values and
identifiers, cross-scope and mutual-exclusion denial, exact error identity,
immutability, and one body read. Eleven retained Worker integrations bind
production default denial, invalid-body and rate-limit ordering, session/
permission/tenant authority, live student authorization, tenant-scoped
Hyperdrive success with counts and sealed audit, and both persistence rollback
paths. The focused module/write-model/route set passed 27/27.

The 145th dedicated gate pins module/private/type/vocabulary/parser ownership,
imports/exports, registrar injection, write-model bridge, direct tests, retained
integrations, and normalized semantic digests. Whole-program TypeScript
TypeChecker evidence proves canonical declaration/export owners, immutable
bindings, static access, and exact reference counts: format type 8, scope type
8, input type 9, and parser 3. Forty-two source plus fifteen test/whole-program
negative categories prove 57 intended failures. Separate parse-clean fixtures
cover renamed/split format collections and types, allowlisted-name shadowing,
property-access/destructured/opaque request decoders, dynamic/CommonJS/wrapper/
`createRequire` loaders, `Reflect.apply(require, ...)`, direct and aliased
`globalThis.require`, alternate owners/exports, mutation, fake or unreachable
tests, integration drift, and stale reports. Stabilizers prove unrelated
`node:module.isBuiltin`, legitimate report-format owners, and non-request
destructuring do not become false positives. Shared reachability evidence now
rejects never-called nested assertions, provably empty callback assertions, and
constant-true early exits even when expected test digests/counts are
recalibrated.

Independent Sol Ultra review found and closed the renamed-format,
destructuring/opaque-parser, loader-factory/alias, loader false-positive, and
test-reachability gaps. The reviewer independently ran 111 old/new parser
differential cases with zero differences, proved byte-identical write-model
runtime emit, reran focused tests/typecheck and both S44bq/S44br gates, and
reported `P0-P3 yok.` Security commit `a74a80a1` permits only the immutable
`c88adea2:file:generic-api-key:75` history-scanner fingerprint for the S44br
SHA-256 verifier manifest; it does not allow a file, path, rule, pattern, or
line range.

Final local verification passed Worker 145/145 with 250 files / 3,526 tests,
full repo 682 files / 6,221 tests, typecheck, zero-warning lint, route-auth
138/138, object-auth 55/55, side-effect policy 13/13 across 97 mutations,
production config 94/94, SAST/SARIF with zero findings/warnings/secrets,
dependency audit with zero vulnerabilities, SecOps provenance,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, Cloudflare
deployment 8/8, and local production-config Wrangler dry-run. Ten explicit
non-fatal pre-existing TSX partial-parse warnings remain in the scanner. The
shell is 24,920 verifier-counted lines under the tightened 25,000 ratchet, with
544 functions, 241 aliases, zero dead aliases, and zero classes. The entrypoint
is down 39,134 lines (61.10%) from the fixed baseline. No credentials,
Cloudflare remote state, managed PostgreSQL, production deployment, or live
production evidence changed; this is local/static refactor evidence, not
production approval.

### S44bs pre-implementation acceptance matrix — report-export creation request boundary

S44bs owns the complete HTTP-request-to-domain-input boundary for
`POST /api/enterprise/reports/exports`. The exact four-key body allowlist,
ten-value `EnterpriseReportType`, two-value `EnterpriseReportFormat`, canonical
`WorkerReportExportCreateInput`, private report-type/format/body-key
vocabularies, private invalid-request factory, bounded period timestamp helper,
and `reportExportCreateInputFromRequest` move together into
`reportExportCreatePrimitives.ts`. The module exports only the three canonical
types and the parser; all vocabularies and helper functions remain private.

The new module must reuse `assertNoOutboxSecretFields` from
`aiOutboxEventPrimitives.ts`, `isRecord`, `isoTimestamp`, and `timestampMs` from
`requestPrimitives.ts`, and exact `WorkerAuthorizationError` identity from
`workerErrors.ts`. It may not copy secret traversal, record/timestamp policy,
or error classes. Period parsing must preserve omitted/null/blank semantics,
trimming and canonical ISO normalization, the exact five-minute future
tolerance relative to the route-injected `now`, paired-start/end requirement,
and inclusive chronological ordering.

`dataGovernanceWriteModel.ts` must type-import and re-export all three canonical
contracts, remove its duplicate declarations, and retain byte-identical runtime
JavaScript against the pre-runtime baseline. `launchReadinessWriteModel.ts`
must type-import the same contracts, remove its private duplicates, and also
retain byte-identical runtime JavaScript. `snapshotReadModel.ts` and
`renewalReadinessHardeningPrimitives.ts` may continue through the existing
data-governance compatibility bridge; the TypeChecker gate must resolve those
aliases to the new canonical symbols. Snapshot-private report hydration
vocabularies remain separate read-model owners and may not become request-
contract owners.

The shell still consumes all three types in report/renewal helper signatures,
so it must type-import them while value-importing only
`reportExportCreateInputFromRequest`. It must remove its duplicate report
types/input, both local vocabularies, period helper, and parser. The route
registrar must retain one exact parser injection into
`registerWorkerReportExportCreateWriteRoutes`. No shell wrapper, duplicate
key/vocabulary/type owner, renamed semantic clone, namespace or aliased access,
computed/dynamic/CommonJS loader, imported-binding write, second parser, or
second route/response sink is permitted.

Enterprise control classification for this behavior-preserving slice:

- route enablement, Hyperdrive cache posture and binding, tenant-header
  validation, request id, injected `now`, 201 success envelope, authorization
  adaptation, and redacted 503 handling remain in
  `reportExportCreateWriteRoutes.ts`;
- DB-backed session authority, `reports.export`, app rate limiting, tenant
  GUC/RLS, SERIALIZABLE transaction, live metric reads, report persistence,
  operational evidence, sealed audit, rollback, and redaction remain in
  `dataGovernanceWriteModel.ts` and its injected dependencies;
- renewal-readiness internal report generation remains in
  `launchReadinessWriteModel.ts`; this request parser cannot create a second
  mutation path or widen its report-type policy;
- idempotency/side-effect classification remains unchanged; the parser performs
  no DB, provider, queue, webhook, audit, or network side effect;
- webhook replay and AI governance are outside this parser boundary and may not
  be introduced, bypassed, or weakened;
- privacy preserves secret traversal before PostgreSQL work, the strict
  four-key allowlist, generic `invalid_request_body` identity, 2,048-character
  declared/actual body ceilings, JSON content-type rule, exact report
  vocabularies, and bounded canonical timestamps;
- production remains fail closed for oversized, malformed, non-object, empty,
  unknown/secret/identity-shaped, invalid type/format/timestamp, single-ended,
  reversed, more-than-five-minutes-future periods, or a non-finite injected
  request clock.

Direct tests must cover every report type and format, no-period and full-period
success, trimmed/canonical/equal timestamps, omitted/null/blank optionals, exact
five-minute future tolerance, paired-period and ordering rules, exact declared/
actual body ceilings, absent/accepted/invalid content types, malformed JSON,
arrays/null/empty roots, unknown/secret/identity-shaped keys, invalid report
types/formats/timestamp types/values, exact
`WorkerAuthorizationError(400, "invalid_request_body")`, request/source
immutability, injected-time immutability, non-finite injected-clock denial, and
one `Request.text()` read. The
seven retained Worker integrations must bind production default denial,
invalid-body pre-DB denial, session and `reports.export` authority, tenant-
scoped Hyperdrive success with live metrics/sealed audit, and both operational-
record and audit rollback/redaction. Existing route-module and both write-model
tests remain additional guards.

The 146th verifier boundary must live in a dedicated check module. It must pin
module/private/type/parser declarations, imports/exports, registrar wiring,
both write-model type bridges, shell type consumers, direct tests, retained
integrations, and normalized semantic digests. A whole-program TypeScript
TypeChecker pass across every non-test Cloudflare source must prove canonical
symbols, exact reference counts, type-only declaration/export ownership,
allowed snapshot read-model vocabularies, static module access, and binding
immutability. S44br's format-vocabulary gate must hand legitimate report-format
ownership to S44bs and reject stale shell/data-governance/launch duplicates. The
gate must bind real Vitest symbols, exact assertion counts, top-level suites,
reachable assertions, executed evidence, and a report newer than every source/
test input.

Parse-clean negative fixtures must cover export/import/type/body-key,
report-type/format vocabulary, declared/actual size, content type, JSON/root/
key, secret traversal, timestamp type/parse/future/pair/order, error, parser,
route, both type bridges, and permissive-fallback drift; private-helper export
or duplicate/renamed/shadowed owner; aliases, wrappers, dynamic import,
CommonJS, `module.require`, namespace/default/import-equals `createRequire`,
Reflect/global/aliased-global loaders, binding mutation, split/spread semantic
collections, property/destructured/opaque permissive request parsers, fake/
commented/mocked/skipped/conditional/loop/nested/empty-callback/early-exit/
unreachable test evidence with recalibrated digests where relevant, retained-
integration drift, recursive analysis, false-positive stability, and genuinely
stale reports.

The shell reduction must lower the current 25,000 ratchet to 24,800 when the
measured entrypoint permits it and may never raise the gate. Route/response
behavior, feature flags, auth/session, tenant/RLS, object authorization,
transaction/mutation/audit order, rate limiting, idempotency, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment must not
change. This remains local/static refactor evidence, not production approval.

S44bs (`eb7b611d`) moved the exact four-key allowlist, ten report types, two
formats, three canonical contracts, private error/period helpers, and request
parser into `reportExportCreatePrimitives.ts` (149 lines). The shell now
type-imports the contracts and value-imports only the parser; duplicate shell
types, vocabularies, helper, and parser are gone. `dataGovernanceWriteModel.ts`
type-imports/re-exports the contracts and `launchReadinessWriteModel.ts`
type-imports them, with both runtime JavaScript emissions byte-identical to the
pre-slice baseline. Auth/session, `reports.export`, tenant GUC/RLS, object
authorization, SERIALIZABLE transaction/locking, live metrics, persistence,
operational evidence, sealed audit, rollback/redaction, rate limiting,
idempotency, webhook replay, AI governance, route, and response ownership did
not move.

The split preserved old/new behavior across the review differential matrix,
then intentionally hardened one pre-existing fail-open edge: a non-finite
route-injected `Date` can no longer disable the five-minute future bound. RED
commit `5432a6bb` proved that a 2050 period was previously accepted when
`now.getTime()` was `NaN`; the canonical parser now rejects that request with
the existing generic 400 error. Eight direct tests and seven retained Worker
integrations cover the complete valid/boundary/denial matrix, including the
new invalid-clock case, pre-DB rejection, session/permission authority,
tenant-scoped Hyperdrive success with sealed audit, and both rollback paths.

The 146th gate pins declarations, imports/exports, route injection, both model
bridges and emits, direct/retained execution, freshness, and exact TypeChecker
ownership/reference counts (format 16, report type 17, input 15, parser 3).
Fifty source plus 41 composite negative categories prove 91 intended failures;
17 recalibrated reachability fixtures reject conditional, early-exit,
break/continue, nested callback/method/accessor, and unreachable assertions.
Thirty-eight parse-clean whole-program fixtures include 15 distinct loader
forms plus assigned/additive/loop/object collections, aliased/intersection/
inherited types, recursive/nested/opaque parsers, alternate owners/exports,
and semantic stability. Shared loader and real-Vitest evidence now also reject
array/object destructuring, nested/computed containers, `Object.assign`,
`Reflect.get`/`Reflect.apply`, returned wrappers, and bound/spread/recursive
module-replacement aliases without broad source or filename exemptions.

Independent Sol Ultra review iteratively found and closed the loader,
semantic-owner, parser-recursion, test-reachability, mock-alias, invalid-clock,
false-positive, and evidence-count gaps. The reviewer reran focused 34/34,
typecheck, zero-warning lint, Worker 146/146, TypeChecker ownership, runtime
parity, and byte-identical model emits, then reported `P0-P3 yok.` Security
commit `0ec6f768` permits only the immutable
`eb7b611d:file:generic-api-key:74` history-scanner fingerprint for the S44bs
SHA-256 verifier manifest; it adds no file, path, rule, secret pattern, or line
range allow.

Final local verification passed Worker 146/146 with 251 files / 3,534 tests,
full repo 683 files / 6,229 tests, typecheck, zero-warning lint, route-auth
138/138, object-auth 55/55, side-effect policy 13/13 across 97 mutations,
production config 94/94, SAST/SARIF with zero findings/warnings/secrets,
dependency audit with zero vulnerabilities, SecOps provenance,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, Cloudflare
deployment 8/8, and local production-config Wrangler dry-run. Ten explicit
non-fatal pre-existing TSX partial-parse warnings remain in the scanner. The
shell is 24,790 verifier-counted lines under the tightened 24,800 ratchet, with
542 functions, 238 aliases, zero dead aliases, and zero classes. The entrypoint
is down 39,264 lines (61.30%) from the fixed baseline. No credentials,
Cloudflare remote state, managed PostgreSQL, production deployment, or live
production evidence changed; this is local/static refactor evidence, not
production approval.

### S44bt pre-implementation acceptance matrix — launch work-order update request boundary

S44bt owns the complete HTTP-request-to-domain-input boundary for
`PATCH /api/enterprise/launch-work-orders/:id`. The exact six-key body
allowlist, four-value `LaunchWorkOrderStatus`, three-value
`LaunchWorkOrderPriority`, canonical `WorkerLaunchWorkOrderUpdateInput`,
read-only status/priority vocabularies, private invalid-request and due-date
helpers, and `launchWorkOrderUpdateInputFromRequest` move together into
`launchWorkOrderUpdatePrimitives.ts`. The module exports only the three
canonical types, the two read-only vocabularies, and the parser. Body-key and
error/timestamp helpers remain private.

The parser must reuse `launchInputSafeText` from `launchInputPrimitives.ts`,
`isRecord`, `isoTimestamp`, and `workerPathParamPattern` from
`requestPrimitives.ts`, and the exact `WorkerAuthorizationError` identity from
`workerErrors.ts`. It may not copy safe-text, path-identifier, record,
timestamp, or error-class policy. The shared vocabularies must be declared as
`ReadonlySet` values and the whole-program gate must reject direct, aliased,
computed, reflective, or wrapper-mediated mutation.

The old shell parser requires at least one state mutation (`status`,
`priority`, `ownerUserId`, or `dueAt`); `ownerName` and `note` are annotations
and cannot independently authorize a mutation. S44bt preserves that rule, the
4,096-character declared/actual ceilings, optional JSON content type, empty-
body rejection, exact key and vocabulary matching, 160-character owner
identifier/name limits, 600-character note limit, control-character denial,
path-safe owner identity, omitted blank note semantics, and canonical ISO
due-date normalization. No new normalization, field alias, mutation command,
or permissive fallback is allowed.

One pre-existing fail-closed defect is deliberately separated from the
behavior-preserving move and must be proved RED before implementation:
`optionalLaunchWorkOrderTimestamp` currently throws a generic hydration error
for an invalid request `dueAt`, so the route adapter classifies client input as
`launch_work_order_update_unavailable`/503 instead of the existing generic
`invalid_request_body`/400 contract. S44bt must add a retained Worker
integration that proves the current 503, then make the request-owned helper
raise `WorkerAuthorizationError(400, "invalid_request_body")` before any
PostgreSQL client is created. The shell's existing generic
`optionalLaunchWorkOrderTimestamp` remains the launch payload-hydration owner
for persisted rows and keeps its current generic-error semantics; it is not a
second request parser or due-date policy owner.

`launchWorkOrderWriteModel.ts` must type-import and re-export the three
canonical contracts, remove its duplicate declarations, and retain byte-
identical runtime JavaScript against the pre-slice baseline.
`launchReadinessWriteModel.ts` must type-import the same contracts and remove
its private duplicates. `incidentWriteModel.ts` and
`customerComplianceWriteModel.ts` must type-import the priority/status
contracts and remove their private duplicates. All four write-model runtime
emissions must remain byte-identical. `snapshotReadModel.ts` may continue
through the launch-work-order write-model compatibility bridge; its private
status/priority sets remain legitimate persisted-row read-model vocabularies
and may not become request-contract owners.

The shell must type-import the three contracts and value-import only the two
read-only vocabularies plus `launchWorkOrderUpdateInputFromRequest`. It must
remove its duplicate priority/status/input declarations, mutable vocabularies,
and parser. Existing shell hydration, queue sorting, incident/compliance,
launch-approval, and DB-write consumers continue to use the canonical types or
read-only vocabularies without changing their runtime paths. The route
registrar retains one exact parser injection into
`registerWorkerLaunchWorkOrderUpdateWriteRoutes`. No shell wrapper, duplicate
or renamed semantic owner, shadow declaration, namespace/aliased/computed
access, dynamic/CommonJS loader, imported-binding write, second parser, or
second route/response sink is permitted.

Enterprise control classification for this slice:

- route enablement, Hyperdrive cache posture/binding, tenant-header
  validation, path parameter parsing, request id, injected clock, success
  envelope, authorization adaptation, and redacted 503 handling remain in
  `launchWorkOrderUpdateWriteRoutes.ts`;
- DB-backed session authority, `implementation.manage`, app rate limiting,
  object visibility, owner organization-unit scope, tenant GUC/RLS,
  transaction/locking, operational and notification persistence, sealed
  audit, rollback, and redaction remain in `launchWorkOrderWriteModel.ts` and
  its injected dependencies;
- idempotency and side-effect classification remain unchanged; this PATCH
  updates tenant-scoped PostgreSQL state and creates no provider, webhook,
  queue, or externally retried side effect at the request parser boundary;
- webhook replay and AI governance are outside this boundary and may not be
  introduced, bypassed, or weakened;
- privacy preserves the strict flat allowlist, generic public error identity,
  control-character denial, identity-shape validation, single body read, and
  no request/body mutation or raw-body logging;
- production remains fail closed for disabled routes, cache-enabled or missing
  Hyperdrive, missing/invalid tenant context, oversized or malformed bodies,
  non-object/empty roots, unknown fields, annotation-only requests, invalid
  vocabularies, unsafe owner fields, invalid due dates, missing/revoked or
  spoof-conflicting sessions, permission/object-scope denial, rate-limit
  denial, and persistence/audit failures.

Direct tests must cover every status and priority, status/priority/owner/due
date update shapes, annotation attachment, blank-note omission, trimmed owner
fields, canonical timezone normalization, exact declared/actual size
boundaries, absent/accepted/invalid content types, malformed JSON, arrays/null/
empty roots, unknown/identity-shaped keys, annotation-only requests, invalid
vocabulary casing/types, owner type/length/control/path failures, invalid due
date type/value, exact `WorkerAuthorizationError(400,
"invalid_request_body")`, source/request immutability, and one
`Request.text()` read. The eleven retained Worker integrations must bind cache
and production-default denial, tenant/body pre-DB denial including the new
invalid-due-date case, session/permission/spoof/rate-limit controls,
tenant-scoped success with operational/notification/sealed-audit evidence, and
rollback/redaction. Existing route-module and launch write-model tests remain
additional guards.

The 147th verifier boundary must live in a dedicated check module. It must pin
module/private/type/value/parser declarations, exact imports/exports,
registrar wiring, all four write-model type bridges and runtime emissions,
shell consumers, direct tests, retained integrations, and normalized semantic
digests. A whole-program TypeScript TypeChecker pass across every non-test
Cloudflare source must prove canonical symbol identity, hard-coded exact
reference counts, type-only declaration/re-export ownership, the allowed
snapshot read-model vocabularies, static module access, binding immutability,
and read-only vocabulary non-mutation. It must bind real Vitest symbols, exact
assertion counts, top-level suites, reachable assertions, executed evidence,
and a report newer than every source/test input.

Parse-clean negative fixtures must cover export/import/type/body-key and
status/priority vocabulary drift; declared/actual size, content type, JSON/
root/key/mutation-presence, text/path/timestamp, error, parser, route, and each
type bridge; mutable or widened vocabularies; private-helper export or
duplicate/renamed/shadowed owners; aliases, wrappers, namespace/default/
import-equals/createRequire, dynamic import, CommonJS/module/Reflect/global
loaders, binding or set mutation, split/spread semantic collections, opaque or
permissive request parsers, fake/commented/mocked/skipped/conditional/loop/
nested/empty-callback/early-exit/unreachable test evidence, retained-
integration drift, recursive analysis, false-positive stability, and genuinely
stale reports.

The measured shell reduction must lower the current 24,800 ratchet to 24,700
when the entrypoint permits it and may never raise the gate. Route/response
behavior except the independently RED-proved invalid-due-date classification,
feature flags, auth/session, tenant/RLS, object authorization,
transaction/mutation/audit order, rate limiting, idempotency, credentials,
Cloudflare remote state, managed PostgreSQL, and production deployment must
not change. This remains local/static refactor evidence, not production
approval.

S44bt (`9ee3ca39`) moved the strict six-key allowlist, three priorities, four
statuses, canonical `LaunchWorkOrderPriority`, `LaunchWorkOrderStatus`, and
`WorkerLaunchWorkOrderUpdateInput`, read-only vocabularies, private request
error/due-date helpers, and `launchWorkOrderUpdateInputFromRequest` into
`launchWorkOrderUpdatePrimitives.ts` (135 lines). The shell imports the parser,
read-only sets, and canonical types while removing duplicate owners and the
request parser. `launchWorkOrderWriteModel.ts` type-imports/re-exports all three
contracts; `launchReadinessWriteModel.ts`, `incidentWriteModel.ts`,
`customerComplianceWriteModel.ts`, and
`districtLaunchUnitActionWriteModel.ts` use canonical type bridges. All five
model runtime JavaScript emissions remain byte-identical to the pre-runtime
baseline. Auth/session, `implementation.manage`, tenant GUC/RLS, object and
owner scope, transaction/locking, persistence, notifications, sealed audit,
rollback/redaction, rate limiting, idempotency, webhook replay, AI governance,
route, and response ownership did not move.

The split preserves behavior except for the independently captured fail-closed
correction: invalid request `dueAt` values now raise the existing generic
`invalid_request_body`/400 before PostgreSQL instead of being adapted to
`launch_work_order_update_unavailable`/503. RED commit `d28554de` proves the
old classification; missing-module RED commit `3836973a` binds the extracted
contract. Commit `6fb2b26e` separately aligns the success fixture with retained
whitespace behavior so evidence hygiene is not hidden in the runtime commit.
Eight direct tests and eleven retained Worker integrations bind the complete
valid, boundary, authorization, tenant, rate-limit, transaction, audit,
rollback, and redaction matrix.

The 147th dedicated gate pins declarations, imports/exports, retained Worker
validators, route injection, five model bridges and runtime emissions, direct
and retained execution, report freshness, exact TypeChecker symbol owners and
reference counts, canonical validation-use sites, immutable read-only sets,
and forbidden runtime loaders. Fifty source, thirteen test, and fifty
parse-clean whole-program fixtures prove 113 intended failures, including 18
loader forms. Prototype/descriptor/`defineProperty` mutations, canonical-count
padding, widened vocabularies, permissive fallbacks, alternate owners,
Promise/Array/IIFE/named wrappers, split or hidden module paths, fake or
unreachable test evidence, and stale reports fail closed. The shared loader
analysis now propagates Promise, collection-callback, and direct-IIFE origins;
runtime source also forbids `require`, `createRequire`, `node:module`, and
dynamic import regardless of target-name obfuscation.

Independent Sol Ultra review ran 350 old/new parser differential cases with no
unexpected difference, proved five byte-identical model emissions, iteratively
closed mutation, widened-vocabulary, count-padding, callback-loader, hidden-
path, and evidence-hygiene gaps, reran the canonical chain, and reported
`P0-P3 yok.` Security commit `f214f290` permits only the immutable
`9ee3ca39:file:generic-api-key:57` history-scanner fingerprint for the S44bt
SHA-256 verifier manifest; it adds no file, path, rule, secret pattern, or line
range allow.

Final local verification passed focused 49/49, Worker 147/147 with 252 files /
3,543 tests, full repo 684 files / 6,238 tests, typecheck, zero-warning lint,
route-auth 138/138, object-auth 55/55, side-effect policy 13/13 across 97
mutations, production config 94/94, SAST/SARIF with zero findings/warnings/
secrets, dependency audit with zero vulnerabilities, SecOps provenance,
Semgrep/Gitleaks/OSV with zero blocked findings or vulnerabilities, Cloudflare
deployment 8/8, and a local production-config Wrangler dry-run. Ten explicit
non-fatal pre-existing TSX partial-parse warnings remain in the scanner. The
shell is 24,676 verifier-counted lines under the tightened 24,700 ratchet, with
541 functions, 235 aliases, zero dead aliases, and zero classes. The entrypoint
is down 39,378 lines (61.48%) from the fixed baseline. No credentials,
Cloudflare remote state, managed PostgreSQL, production deployment, or live
production evidence changed; this is local/static refactor evidence, not
production approval.

The 2026-07-13 route-control hardening removed the public enterprise health
alias and made SSO/Clerk/fal.ai/IdP network counters depend only on a bounded
`CF-Connecting-IP` peer plus hashed tenant and exact operation ownership. The
entrypoint now measures 24,678 verifier-counted lines, so the ratchet is pinned
to that exact value. `X-Forwarded-For` and `X-Real-IP` cannot become Worker
rate-limit or audit authority, and route-operation drift, tenant-scope removal,
or trusted-peer substitution fails the AST/TypeChecker ownership fixtures.

## 11. Line-count ratchet gate (added in Slice S1, tightened every wave)

`scripts/verify/cloudflare-api-worker-contract.mjs` has a check
`api-worker-entrypoint-line-budget`:

```js
const apiWorkerMaxLines = 24514; // exact current ratchet: lower, never raise
```

- Fails when `apiWorkerSource.split("\n").length > apiWorkerMaxLines`.
- Every wave-closing or entrypoint-reducing hardening slice lowers the constant
  to the exact then-current verifier line count. Raising the constant is
  forbidden and must be treated as a broken gate, not a config tweak.

### 11a. Verifier maintainability debt

`scripts/verify/cloudflare-api-worker-contract.mjs` is intentionally protecting
the split, but it has become its own large harness. Do not weaken or delete it
to reduce line count. The next safe maintenance path is a dedicated verifier
slice that preserves the same report shape and checks while moving path/source
registration and check families into modules such as:

- `scripts/verify/cloudflare-api-worker/manifest.mjs`
- `scripts/verify/cloudflare-api-worker/source-loader.mjs`
- `scripts/verify/cloudflare-api-worker/checks/line-budget.mjs`
- `scripts/verify/cloudflare-api-worker/checks/route-inventory.mjs`
- `scripts/verify/cloudflare-api-worker/checks/write-model-boundaries.mjs`
- `scripts/verify/cloudflare-api-worker/checks/primitive-boundaries.mjs`
- `scripts/verify/cloudflare-api-worker/checks/rate-limit.mjs`
- `scripts/verify/cloudflare-api-worker/checks/behavior-tests.mjs`

That split must be behavior-preserving and must run the old and new verifier
against the same fixture/report before deleting any orchestration logic.
- History: S1 set it to `64100`; it sat unchanged through Waves 2–3 at
  `60500` (never re-tightened at those wave closes, a process gap fixed
  here); lowered to `49400` at the Wave 4 close (actual: 49,346 lines,
  2026-07-08, commit `88ef939a`), reflecting the removal of Waves 1–4's 21
  slices in one retroactive tightening; lowered to `34100` at the S33 ratchet
  checkpoint (actual verifier line count: 34,048, 2026-07-09, commit
  `76feef`), locking in the read/write-model extraction headroom through S33
  while Wave 8 continues through S39; lowered to `32800` at S37 (actual:
  32,702 lines, commit `3363dbf`), then to `32200` at S38 (actual: 32,125
  lines, commit `a07c2acc`), then to `32100` at the S39/Wave 8 close (actual:
  32,001 lines, commit `e7366251`), then to `31800` at S40 (actual: 31,728
  lines, commit `286721c3`), then to `31600` at S41 (actual: 31,557 lines
  after in-flight idempotency 423 hardening, commits `95c9937d` / `feafe69d`).
  S42 held the same `31600` ceiling (actual: 31,565 lines, commit
  `fb93b236`) because the enqueue helper moved from the already-extracted Fal
  model into a shared module and the Worker gained only explicit Fal/Clerk
  wiring; raising the ratchet was neither necessary nor permitted. S43 then
  tightened the ratchet to `31400` after dead shell types were removed (actual:
  31,345 lines, commit `cdca0e54`). S44a held that ceiling while reducing the
  entrypoint to 31,321 lines (`b8caf5b3`); the next hundred-line ratchet remains
  31,400. S44b reduced the entrypoint again to 31,306 lines (`c34ada42`), which
  still rounded up to the same monotonic 31,400 ceiling. S44c then reduced the
  entrypoint to 31,173 lines and tightened the ratchet to 31,200 (`1ddb70ef`).
  S44d moved the shared PostgreSQL app-rate limiter, reducing the entrypoint to
  31,064 lines and tightening the ratchet to 31,100 (`69311290`). S44e moved
  the typed configuration boundary, reducing the entrypoint to 30,126 lines
  and tightening the ratchet to 30,200 (`b15333e2`). S44f then reduced the
  entrypoint to 30,056 lines and tightened the ratchet to 30,100 (`c3105c4f`).
  S44g moved the session-policy exception request parsers, reducing the
  entrypoint to 29,925 lines and tightening the ratchet to 30,000 (`bbebbe26`).
  S44h moved the closed demo-session request parser, reducing the entrypoint to
  29,862 lines and tightening the ratchet to 29,900 (`f6a64c1e`).
  S44i moved roster-import issue status parsing, reducing the entrypoint to
  29,789 lines and tightening the ratchet to 29,800 (`33a9a2cf`).
  S44j moved LMS sync retry parsing, reducing the entrypoint to 29,746 lines;
  the 29,800 ratchet remains unchanged (`129dd4a1`).
  S44k added the fail-closed actual-body guard, bringing the entrypoint to
  29,750 lines under the unchanged 29,800 ratchet (`6416f583`).
  S44l extracted the corrected empty-command parser, reducing the entrypoint to
  29,715 lines under the unchanged 29,800 ratchet (`d00b9102`).
  S44m extracted implementation-checklist status parsing and canonicalized its
  shared status vocabulary, reducing the entrypoint to 29,645 lines and
  tightening the ratchet to 29,700 (`a69e3198`).
  S44n extracted admin-notification status parsing and canonicalized its status
  vocabulary across five write models, reducing the entrypoint to 29,587 lines
  and tightening the ratchet to 29,600 (`d9ed9db6`).
  S44o extracted data-subject-request status parsing and its shared Worker
  vocabulary, reducing the entrypoint to 29,533 lines under the unchanged
  29,600 ratchet (`e6cd363f`).
  S44p extracted the IdP directory retry-event path primitive, reducing the
  entrypoint to 29,519 lines under the unchanged 29,600 ratchet (`0777cedf`).
  S44q extracted the workspace-mode primitive cluster, reducing the entrypoint
  to 29,446 lines and tightening the ratchet to 29,500 (`5f628a32`).
  S44r extracted the shared launch input helper and policy-readiness parser,
  reducing the entrypoint to 29,387 lines and tightening the ratchet to 29,400
  (`0bb7eba5`).
  S44s extracted launch-approval work-order request parsing, reducing the
  entrypoint to 29,345 lines under the unchanged 29,400 ratchet (`fb2d955f`).
  S44t extracted tenant launch activation request parsing, reducing the
  entrypoint to 29,292 lines and tightening the ratchet to 29,300 (`17d92955`).
  S44u extracted data-governance hardening request parsing, reducing the
  entrypoint to 29,241 lines under the unchanged 29,300 ratchet (`dc1246ca`).
  S44v extracted data-retention request parsing and mode vocabulary, reducing
  the entrypoint to 29,186 lines and tightening the ratchet to 29,200
  (`0ad5b285`).
  S44w extracted tenant launch sign-off request parsing, reducing the
  entrypoint to 29,122 lines under the unchanged 29,200 ratchet (`740c4f0a`).
  S44x extracted AI safety hardening review-note parsing, reducing the
  entrypoint to 29,059 lines and tightening the ratchet to 29,100
  (`4b42ceef`).
  S44y extracted approval-status parsing and its shared vocabulary, reducing
  the entrypoint to 29,007 lines under the unchanged 29,100 ratchet
  (`02c9efed`).
  S44z extracted usage-report period query parsing, reducing the entrypoint to
  28,965 lines and tightening the ratchet to 29,000 (`e3d54fdf`).
  S44aa extracted template-use context parsing and canonicalized its request
  types, reducing the entrypoint to 28,907 lines under the unchanged 29,000
  ratchet (`ecc7c968`).
  S44ab extracted template version/rollback request parsing, shared validators,
  and canonical request types, reducing the entrypoint to 28,738 lines and
  tightening the ratchet from 29,000 to 28,800 (`f5ec67c2`).
  S44ac extracted template-assignment request parsing, its canonical request
  type, and shared validation/error helpers, reducing the entrypoint to 28,578
  lines and tightening the ratchet from 28,800 to 28,600 (`ab7903ef`).
  S44ad removed zero-consumer extraction residue and restored the zero-warning
  SAST/SARIF gate, reducing the entrypoint to 28,558 lines under the unchanged
  28,600 ratchet (`045d5a38`).
  S44ae extracted assignment-rubric request parsing, helpers, and canonical
  request types, reducing the entrypoint to 28,397 lines and tightening the
  ratchet from 28,600 to 28,400 (`b0738137`).
  S44af extracted assignment-submission request parsing, shared review helpers,
  and its canonical request type, reducing the entrypoint to 28,327 lines under
  the unchanged 28,400 ratchet (`1c3a6592`).
  S44ag extracted assignment-submission review parsing, helpers, and canonical
  request types, reducing the entrypoint to 28,195 lines and tightening the
  ratchet from 28,400 to 28,200 (`7e217365`).
  S44ah extracted assignment-delivery parsing, helpers, and its canonical
  request type, reducing the entrypoint to 28,115 lines under the unchanged
  28,200 ratchet (`7372fa53`).
  S44ai extracted assignment-LMS-sync parsing and its canonical request type,
  reducing the entrypoint to 28,068 lines and tightening the ratchet from
  28,200 to 28,100 (`46a579ed`).
  S44aj extracted LMS readiness-hardening parsing and its canonical request type,
  reducing the entrypoint to 27,978 lines and tightening the ratchet from
  28,100 to 28,000 (`3a889a4b`).
  S44ak extracted policy-violation status parsing and its canonical request
  type, reducing the entrypoint to 27,906 lines under the unchanged 28,000
  ratchet (`fc85890f`).
  S44al extracted policy-violation remediation work-order parsing and its
  canonical request type, reducing the entrypoint to 27,838 lines under the
  unchanged 28,000 ratchet (`e05fafa0`).
  S44am extracted user-deprovision parsing and its canonical request type,
  reducing the entrypoint to 27,782 lines under the unchanged 28,000 ratchet
  (`1e118d9d`).
  S44an extracted launch SLA monitor parsing and its two canonical request
  types, reducing the entrypoint to 27,722 lines under the unchanged 28,000
  ratchet (`ddca206b`).
  S44ao extracted launch-readiness hardening parsing and its canonical base
  request type, reducing the entrypoint to 27,661 lines under the unchanged
  28,000 ratchet (`5e9d79e5`).
  The pre-S44ap prerequisite moved the shared timestamp parser into
  `requestPrimitives.ts`, reducing the entrypoint to 27,656 lines under the
  unchanged 28,000 ratchet (`6aa139f4`).
  S44ap extracted access-review creation parsing, its shared ISO helper, and
  canonical base request type, reducing the entrypoint to 27,589 lines and
  tightening the ratchet from 28,000 to 27,600 (`3601f713`).
  The pre-S44aq fail-closed completion-note guard temporarily increased the
  entrypoint to 27,596 lines under the unchanged 27,600 ratchet (`04b9a8b9`).
  S44aq extracted access-review hardening parsing and its canonical request
  type, reducing the entrypoint to 27,517 lines under the unchanged 27,600
  ratchet (`34a6324e`).
  S44ar extracted access-review completion parsing and its canonical request
  type, reducing the entrypoint to 27,441 lines and tightening the ratchet from
  27,600 to 27,500 (`bffca3fe`).
  S44as extracted user-role update parsing, its canonical request type, and the
  exact local role vocabulary, reducing the entrypoint to 27,387 lines and
  tightening the ratchet from 27,500 to 27,400 (`6a79a3fd`).
  S44at extracted role-permission parsing, normalization, its canonical request
  type, and the exact local permission vocabulary, reducing the entrypoint to
  27,321 lines under the unchanged 27,400 ratchet (`8f1afb6f`).
  S44au extracted launch work-order SLA review parsing and its canonical request
  type, reducing the entrypoint to 27,244 lines and tightening the ratchet from
  27,400 to 27,300 (`5ad97ee3`).
  S44av extracted launch-operations policy parsing and its canonical request
  type, reducing the entrypoint to 27,163 lines and tightening the ratchet from
  27,300 to 27,200 (`d2e4f082`).
  S44aw extracted launch-approval hardening parsing and its canonical request
  type, reducing the entrypoint to 27,091 lines and tightening the ratchet from
  27,200 to 27,100 (`62740d00`).
  S44ax extracted adoption-readiness hardening parsing and its canonical
  request type, reducing the entrypoint to 26,987 lines and tightening the
  ratchet from 27,100 to 27,000 (`2ed24c44`).
  S44ay extracted renewal-readiness hardening parsing and its canonical request
  type, reducing the entrypoint to 26,870 lines and tightening the ratchet from
  27,000 to 26,900 (`b57894df`).
  S44az extracted district launch unit-action parsing, its canonical Worker
  request/action types, and the private action vocabulary, reducing the
  entrypoint to 26,791 lines and tightening the ratchet from 26,900 to 26,800
  (`4d3a53ea`).
  S44ba extracted student-create identity parsing, its canonical request type,
  and the shared student/classroom/organization-unit identifier validator,
  reducing the entrypoint to 26,706 lines under the unchanged 26,800 ratchet
  (`7a3702ca`).
  S44bb extracted classroom-create identity parsing, its canonical request
  type, subject vocabulary, and shared roster grade/count/subject validators,
  reducing the entrypoint to 26,573 lines and tightening the ratchet from
  26,800 to 26,600 (`dd524a81`).
  S44bc extracted risk-remediation plan parsing and its canonical request type,
  reducing the entrypoint to 26,463 lines and tightening the ratchet from
  26,600 to 26,500 (`1d5a82ed`).
  S44bd extracted the shared AI outbox claim/dispatch parser, bounded integer
  helper, and canonical claim input, reducing the entrypoint to 26,373 lines
  and tightening the ratchet from 26,500 to 26,400 (`a805c298`).
  S44be extracted dispatch-result parsing, canonical result types, outcome
  vocabulary, and secret-safe error validation, reducing the entrypoint to
  26,263 lines and tightening the ratchet from 26,400 to 26,300 (`6fb40506`).
  S44bf extracted the outbox read status/limit query parser and canonical status
  type while reusing the existing generic filter contract, reducing the
  entrypoint to 26,223 lines under the unchanged 26,300 ratchet (`5b3585d3`).
- Expected trajectory (indicative, not contractual, re-baselined from the
  Wave 4 actual): W5–W6 ≈ 47k, W7 ≈ 40k, W8 ≈ 31k, W9 ≈ 27k, W10 = measured
  floor.

## 12. Slice S1 — Clerk webhook write model (fully specified)

**Files:**
- Create: `cloudflare/api-worker/clerkWebhookWriteModel.ts`
- Create: `cloudflare/api-worker/clerkWebhookWriteModel.test.ts`
- Modify: `cloudflare/api-worker.ts` (delete moved code; import + wire)
- Modify: `scripts/verify/cloudflare-api-worker-contract.mjs`
- Modify: `docs/enterprise-security-baseline.md`,
  `docs/enterprise-hardening-ledger.md`

**Moves (verbatim):**
- `insertClerkWebhookEvent` (anchor 54429) — insert, replay select,
  cross-tenant replay rejection, replay reset.
- `updateClerkWebhookEventStatus` (anchor 54502).
- `processClerkWebhookInPostgres` (anchor 54526) — RLS set_config → sanitize
  (via primitives) → insert/replay → replayed short-circuit → outbox enqueue →
  status update → result.
- SQL constants: `clerkWebhookEventInsertSql` (6208),
  `clerkWebhookEventReplaySelectSql` (6219),
  `clerkWebhookEventReplayResetSql` (6232),
  `clerkWebhookEventStatusUpdateSql` (6248).
- Type: `WorkerClerkWebhookRegistration` (3124).

**Stays in place (import, don't move):** everything in
`clerkWebhookPrimitives.ts` (`sanitizeClerkWebhookHeadersForPersistence`,
`sanitizeClerkWebhookPayloadForPersistence`, `clerkWebhookOutboxPayload`,
`clerkWebhookDataId`, `WorkerClerkWebhookEvent`); `webhookEventFromRow` +
`WebhookEventRow` from `webhookEventPrimitives.ts`;
`withWorkerPostgresTransaction` from `postgresTransaction.ts`; the route module
`clerkWebhookWriteRoutes.ts` (unchanged).

**Dependency injection (factory input):**

```ts
export type ClerkWebhookPostgresWriteModelDependencies = {
  authorizationError(status: 400 | 403 | 404 | 409, code: string): Error;
  enqueueOutboxEvent(input: EnqueueClerkOutboxEventInput): Promise<EnterpriseOutboxEvent>;
  legacyIdToUuid(kind: "enterprise_tenant", externalKey: string): Promise<string>;
  serviceName: string;
};

export function createClerkWebhookPostgresWriteModel(
  dependencies: ClerkWebhookPostgresWriteModelDependencies
): {
  insertClerkWebhookEvent: typeof insertClerkWebhookEvent;
  processClerkWebhookInPostgres: typeof processClerkWebhookInPostgres;
  updateClerkWebhookEventStatus: typeof updateClerkWebhookEventStatus;
};
```

Entrypoint wiring keeps `WorkerAuthorizationError` construction and
`enqueueFalAiOutboxEvent`/`workerLegacyIdToUuid` on the monolith side until
Wave 9. The route module's `processWebhook` option now receives the factory
product instead of the inline function — same signature, no route edit beyond
the wiring object.

**Test cases (minimum 13, fake recording client):**
1. RLS `set_config` first with tenant UUID from `legacyIdToUuid`.
2. Happy path SQL order: insert → outbox enqueue → status update to
   `processed`; response contains `webhookEvent`, `outboxEvents[1]`, empty
   `mediaAssets`.
3. Insert-conflict + replay select returns `processed` event → replayed
   short-circuit: no outbox enqueue, no status update, `replayed` result shape.
4. Replay select returns `ignored` event → same short-circuit.
5. Replay select returns cross-tenant row → 403
   `clerk_webhook_replay_cross_tenant`, no further statements.
6. Replay select empty → 409 `clerk_webhook_replay_unavailable`.
7. Replay reset path: non-terminal existing event → reset SQL runs with
   expected values; reset returning no row → 409
   `clerk_webhook_replay_reset_failed`.
8. Status update returning no row → 404 `clerk_webhook_event_not_found`.
9. Outbox enqueue failure → transaction rolls back (ROLLBACK recorded), error
   surfaces, status update never runs.
10. Status-update failure → ROLLBACK recorded, error surfaces.
11. Sanitizers invoked before insert (headers/payload fixtures pass through
    primitives; assert insert values are the sanitized outputs).
12. Thrown errors never include the connection string (assert on message for
    scripted failures).
13. Factory purity: no imports from the entrypoint; the module works with only
    injected deps (structurally enforced by the verifier fragment check, still
    asserted in the test via a fully-faked dependency set).

**Verifier edits:** per section 8 — add module/test paths, boundary check
(exports `processClerkWebhookInPostgres`, entrypoint imports
`./api-worker/clerkWebhookWriteModel`, entrypoint no longer contains
`async function processClerkWebhookInPostgres(` /
`const clerkWebhookEventInsertSql`), register the test file, and add the
S1 ratchet constant (section 11) in the same commit.

**Gates + commits:** exactly section 6 with `<domain>` = `clerk webhook`.

## 13. Slice S2 / S3 summaries (full detail at slice start, per section 2)

- **S2 `aiOutboxWriteModel.ts`:** all four outbox lifecycle commands move
  together (HTTP claim/dispatch-result/retry + queue-consumer record variant)
  so the queue path can never drift from the HTTP path. Extra test cases:
  claim window/stale-processing selection values, `sent` vs failure SQL
  branch, `ai_outbox_event_not_claimable` 404, queue-variant behavior parity
  with HTTP variant on the same fixtures.
- **S3 `aiJobSubmissionWriteModel.ts`:** the most complex single command:
  session authority (`resource.generate`), idempotency claim/replay/complete,
  governance evaluation, budget reservation, credential last-used update
  (409 on missing), outbox insert with secret-field assertion, read-back.
  Governance/idempotency helpers are injected; they move in Wave 9. Extra
  test cases: idempotency replay short-circuit before governance; budget
  metadata composition; `ai_provider_credential_missing` 409; secret-field
  rejection before any insert; 202 response envelope with
  `completeWorkerIdempotencyKey` recorded before COMMIT.

## 14. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Silent behavior drift during move | Step 0 end-to-end acceptance matrix + verbatim-move rule + SQL-order tests + exact TypeScript ownership/consumer proofs + the current contract-scoped integration suite from a regenerated report |
| Verifier fragment lists go stale | Section 8 protocol is part of the same commit as the move; verifier green is a push precondition |
| Queue consumer path forgotten | S2 explicitly includes `recordAiOutboxDispatchResultFromQueueInPostgres`; queue wiring covered by existing `aiOutboxQueue.test.ts` |
| Shared SQL moved too early | Section 5 rule 7: SQL moves with its last inline consumer |
| Line ratchet blocks hotfixes | Ratchet only guards `api-worker.ts`; a hotfix that adds shell lines must extract at least the same number in the same sequence. The ratchet is never raised; if that cannot be achieved safely, stop and redesign the change. |
| Context loss between sessions | This plan + ledger entries per slice + section 2 freshness rules; resume = read baseline ledger, run verifier, pick next unchecked slice |
| Evidence-chain invalidation | Refactor ≠ security sprint rule; no control levels change; ledger wording keeps local-evidence vs live-evidence distinction |

## 15. Definition of done

1. All 25 package-closing waves in the canonical domain ownership manifest are
   complete, with their test-first atomic module commits and green package
   acceptance matrices.
2. `rg -c '^async function \w+InPostgres\(' cloudflare/api-worker.ts` → 0;
   `rg -c '^async function read\w+FromPostgres\('` → 0;
   `rg -c '^const \w+Sql = '` → 0 (or documented residue with justification
   in the S46 ledger entry).
3. Entrypoint at or below the final ratchet value; ratchet constant equals
   measured floor.
4. `verify:cloudflare-api-worker` and
   `verify:cloudflare-api-worker-domain-ownership` are green; the full test
   suite is green; 138 OpenAPI operations and all explicit Worker-only routes
   retain exact AST/TypeChecker ownership.
5. `AGENTS.md` bundle-budget line reflects the enforced gate.
6. Security baseline, split plan, daily continuity log and hardening ledger
   contain the final package reconciliation; no stale monolith, duplicate,
   compatibility-only, unowned test, or unowned verifier wording remains.

---

_Plan owner: Digentra engineering. Planning and implementation: current primary
model at extra-high. Additional review is user-requested, not a routine
per-slice completion gate._
_Created 2026-07-05 against commit `5eaab010`; remaining work domain-rebaselined
2026-07-12. Update in-place per section 2._
