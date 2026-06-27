---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Faz 2.1 — Worker Route Matrix

## 1. Context

This sub-phase belongs to Phase 2, Worker Migration Route Inventory Closure. `npm run verify:cloudflare-api-worker` currently passes and reports 141 canonical routes, 75 Worker declarations, 78 effective Worker routes, 71 moved routes, and 70 missing write routes. This is the central route-migration planning surface.

## 2. Goal

Turn the 70 missing Worker write routes into a grouped route matrix that can drive small, safe Hono migration slices without confusing Express legacy origin behavior with Worker parity.

## 3. Description

The route matrix is a planning artifact for later implementation. It classifies missing write routes by domain, risk, suggested disposition, and evidence requirement. The fastest validation signal is rerunning `npm run verify:cloudflare-api-worker` before and after any implementation slice.

## 4. Scope

- Classify missing write routes by domain.
- Identify candidate first-slice routes.
- Mark routes that may require live evidence or human decision.
- Preserve feature-flag, RLS/session, permission, response allow-list, and rollback requirements.
- Keep Express as legacy origin until parity is explicit.

## 5. Out of Scope

- Implementing any Hono route.
- Editing `cloudflare/api-worker.ts`.
- Editing `scripts/verify/cloudflare-api-worker-contract.mjs`.
- Enabling Worker production flags.
- Deploying Cloudflare resources.

## 6. Current Repository Evidence

`scripts/verify/cloudflare-api-worker-contract.mjs` contains `expectedWorkerMissingWriteRoutes` with 70 routes. The same verifier passed with 7/7 checks. `docs/enterprise-deployment.md` says Express is not the production Worker strategy and endpoints should move into Worker-native Hono handlers. `Planner-docs/Autopsy.md` marks the 70 remaining write routes as a P0 planning signal.

Route matrix:

| Domain | Missing routes | Risk | Suggested disposition | First-slice suitability |
| --- | --- | --- | --- | --- |
| Identity/auth bootstrap | `auth/accept-invitation`, `auth/demo-session`, `auth/sso-session` | critical | migrate late after live SSO/session proof | no |
| Identity directory sync | `idp-directory-*`, SSO hardening/claims | high | migrate after auth proof grouping | no |
| Roster/admin identity | teacher seats, classrooms, students, roster imports/sync jobs | high | migrate in small groups with object auth tests | later |
| Learning operations | assignments, submissions, LMS retry/readiness, rubric | high | migrate after assignment authority grouping | later |
| Template operations | templates create/assign/rollback/use/versions/governance | high | migrate as template lifecycle group | later |
| Governance/settings | billing, branding, export policy, security policy, SSO, workspace mode | high | migrate with tenant settings authority | medium |
| Compliance/data governance | compliance policies/ack/work-orders, data exports/retention/DSR | high | migrate with operational digest checks | medium |
| Launch/customer success/incidents | launch work orders, SLA, readiness, adoption, renewal, incidents, milestones | medium-high | good candidate after digest pattern selection | yes |
| Reports/risk | reports exports, risk remediation | medium-high | migrate after evidence export boundary review | medium |
| Resource generation | `POST /api/generate-resource` | critical | migrate late; core product and AI path | no |

## 7. Planned Work Breakdown

- F2.1-01 — Extract missing route inventory
  - Description: Use the verifier's `expectedWorkerMissingWriteRoutes` as the current route list.
  - Output: grouped matrix in this sub-plan.
- F2.1-02 — Classify by domain and blast radius
  - Description: Group routes into auth, roster, learning, governance, compliance, launch, AI/product, and reports.
  - Output: risk and disposition table.
- F2.1-03 — Identify low-blast-radius first candidates
  - Description: Prefer routes with established operational-record patterns and no SSO/bootstrap/provider dispatch.
  - Output: candidate list for `Faz2.2`.
- F2.1-04 — Define route-level invariant checklist
  - Description: Require feature flag, tenant header, Hyperdrive cache denial, session token hash, permission, RLS transaction, narrow response, rollback tests.
  - Output: route migration checklist for implementation.

## 8. Acceptance Criteria

- When the matrix is reviewed, all 70 missing write routes are represented by domain group or explicitly marked late/critical.
- When first-slice candidates are selected, they exclude auth bootstrap, resource generation, and provider dispatch.
- Route migration checklist must preserve tenant/session/RLS/permission invariants from ontology.
- Acceptance signal MP-PH2-AS-01 maps to current Worker contract evidence.

## 9. Validation and Test Approach

- Local contract: `npm run verify:cloudflare-api-worker`
- API contract: `npm run verify:enterprise-api-contract`
- Future implementation validation: `npm run test:unit -- cloudflare/api-worker.test.ts`
- Security validation: route-specific negative tests for missing tenant, invalid session, invalid path/body, permission denial, digest mismatch, rollback, and secret redaction.

## 10. Dependencies and Sequencing

depends_on: Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md.
blocks: Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md.
can_run_in_parallel_with: none.
activation_conditions: current Worker route contract evidence exists and can be refreshed locally.

No live credentials are required. Goal-mode risk is high because route inventory and route semantics are broad. A repo explorer and security reviewer are recommended for future implementation.

## 11. Risks and Mitigations

- Risk: Route matrix omits a missing route.
  - Impact: False parity.
  - Mitigation: Use verifier route list and rerun contract.
- Risk: Easy-looking route hides object authorization.
  - Impact: Cross-tenant mutation risk.
  - Mitigation: Require baseline and live object authority checks before write.
- Risk: Route groups become too large.
  - Impact: Hard review and rollback.
  - Mitigation: First implementation slice should be 2-5 routes maximum.

## 12. Desired End State

The team has a route migration matrix that converts "70 missing writes" into practical domains and a safe candidate pool for the first Hono Worker write-route implementation goal.

## 13. Next Sub-Phase Transition Criteria

- `npm run verify:cloudflare-api-worker` passes.
- First candidate group is selected.
- Critical late routes are explicitly deferred.
- No production flags are enabled.

### Implementation Contract

```json
{
  "contract_version": 1,
  "implementation_paths": [
    {"path": "scripts/verify/cloudflare-api-worker-contract.mjs", "state": "actual"},
    {"path": "src/features/enterprise/enterpriseApiContract.ts", "state": "actual"}
  ],
  "validation_commands": [
    {"id": "VAL-01", "argv": ["npm", "run", "typecheck"], "cwd": ".", "expected_exit_code": 0, "expected_result": "TypeScript exits 0 while route inventory planning remains source-compatible.", "timeout_seconds": 180, "network": "deny", "probe_tier": 1},
    {"id": "VAL-02", "argv": ["npm", "run", "test"], "cwd": ".", "expected_exit_code": 0, "expected_result": "Local tests exit 0 before route migration implementation begins.", "timeout_seconds": 300, "network": "deny", "probe_tier": 1}
  ],
  "parent_signals": ["MP-PH2-AS-01"],
  "dependencies": {
    "depends_on": ["Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md"],
    "blocks": ["Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md"],
    "can_run_in_parallel_with": [],
    "activation_conditions": ["work/cloudflare-api-worker-contract-report.json exists from a current verifier run"]
  },
  "outputs": ["cloudflare/api-worker.ts", "cloudflare/api-worker.test.ts", "scripts/verify/cloudflare-api-worker-contract.mjs"],
  "risk_class": "high",
  "risk_domains": ["auth", "authorization", "stateful_runtime", "distributed_runtime", "cache", "personal_data"],
  "security_review_required": true
}
```
