---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Faz 2.2 — First Write Slice Selection

## 1. Context

This sub-phase selects the first implementation candidate from the missing Worker write-route matrix. The goal is not to pick the most glamorous route; it is to pick a small slice that exercises the Hono write pattern without touching auth bootstrap, core resource generation, or live provider dispatch.

## 2. Goal

Select a first Cloudflare/Hono write-route slice that is small, locally testable, production-disabled by default, and representative enough to validate the route migration pattern.

## 3. Description

The first slice should use an established operational-record or settings mutation pattern with clear request validation, session authority, permission checks, transaction rollback, and narrow response body. The fastest feedback loop is Worker unit tests plus `verify:cloudflare-api-worker`.

## 4. Scope

- Compare candidate route groups.
- Exclude critical late routes.
- Recommend a first local implementation slice.
- Define required validation and ledger updates for Step 4.
- Keep live/external actions out of the first slice.

## 5. Out of Scope

- Implementing the routes now.
- Choosing all future route groups.
- Enabling production Worker flags.
- Running Cloudflare deploy or live Hyperdrive probes.

## 6. Current Repository Evidence

Recent Worker migration commits moved identity/access-control routes such as invitations, deprovisioning, role permissions, user roles, access reviews, curriculum standard update, and compliance violation status. The next useful slice should build on patterns already present in `cloudflare/api-worker.ts` and `cloudflare/api-worker.test.ts`.

Recommended first candidate group:

| Candidate | Routes | Why suitable | Caution |
| --- | --- | --- | --- |
| Launch work-order lifecycle | `PATCH /api/enterprise/launch-work-orders/:id`, `POST /api/enterprise/launch-work-orders/sla-review`, `POST /api/enterprise/launch-work-orders/sla-monitor` | Operational-record pattern, launch ops domain, no auth bootstrap, no provider dispatch, good audit/evidence behavior | SLA monitor may have timeout/side-effect complexity; split if needed |
| Customer success small group | `POST /api/enterprise/customer-success/health-review`, `PATCH /api/enterprise/customer-success/milestones/:id` | Related launch/customer domain, likely operational-record writes | Needs object authority and milestone lifecycle checks |
| Organization unit small group | `POST /api/enterprise/organization-units`, `PATCH /api/enterprise/organization-units/:id` | Clear tenant-admin write surface | Higher object/roster blast radius |

Default first slice recommendation: start with `PATCH /api/enterprise/launch-work-orders/:id` plus one of `POST /api/enterprise/launch-work-orders/sla-review` or `POST /api/enterprise/launch-work-orders/sla-monitor`, then add the second SLA route only if test setup stays small.

## 7. Planned Work Breakdown

- F2.2-01 — Confirm first route group
  - Description: Review launch work-order route semantics in Express and domain helpers.
  - Output: final first-slice route list.
- F2.2-02 — Define feature flags
  - Description: Add or identify production-disabled Worker flags for chosen routes.
  - Output: planned `ENABLE_WORKER_*` flag names.
- F2.2-03 — Define negative test set
  - Description: Missing tenant, missing Hyperdrive, unsafe cache mode, invalid id/body, invalid session, permission denial, digest mismatch, rollback.
  - Output: test matrix for `cloudflare/api-worker.test.ts`.
- F2.2-04 — Define docs/ledger update
  - Description: Material route migration must update enterprise baseline/hardening ledger after implementation.
  - Output: planned ledger update locations.

## 8. Acceptance Criteria

- When Step 4 starts, the first slice contains no more than 2-5 routes.
- When selected routes are reviewed, the slice excludes auth bootstrap, resource generation, provider dispatch, and mobile store work.
- Each selected route must have a feature flag and clear permission.
- Each selected route must have a rollback/negative test plan.
- Step 4 can implement locally without external mutation.

## 9. Validation and Test Approach

- Focused tests: `npm run test:unit -- cloudflare/api-worker.test.ts`
- Worker contract: `npm run verify:cloudflare-api-worker`
- TypeScript: `npm run typecheck`
- Ledger continuity: `npm run verify:enterprise-security-baseline` and `npm run verify:enterprise-continuity-ledger` after docs update.
- Live readiness: explicitly not part of this first local slice.

## 10. Dependencies and Sequencing

depends_on: Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md.
blocks: Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md.
can_run_in_parallel_with: none.
activation_conditions: route matrix is current and the first candidate group stays away from auth bootstrap, resource generation, provider dispatch, and live integration mutation.

Human review is required before route implementation if the selected route group changes to auth, resource generation, provider dispatch, or external integration mutation. Goal-mode risk is high because route semantics require careful source reading.

## 11. Risks and Mitigations

- Risk: SLA monitor route has hidden side effects.
  - Impact: First slice becomes too large.
  - Mitigation: Start with `PATCH /launch-work-orders/:id` and only include SLA route if bounded.
- Risk: Route implementation duplicates Express logic incorrectly.
  - Impact: Divergence between runtimes.
  - Mitigation: Use existing domain helper behavior tests as characterization evidence.
- Risk: Missing ledger update fails continuity later.
  - Impact: Future goal resumes from stale state.
  - Mitigation: Make docs update part of Step 4 done criteria.

## 12. Desired End State

The first implementation goal has a concrete route list, validation commands, feature flag posture, negative tests, and ledger update requirement. It can be started after Step 3 audit without asking the user to reframe the migration.

## 13. Next Sub-Phase Transition Criteria

- First route group is selected.
- Execution contract lists concrete files and commands.
- Critical late routes remain deferred.
- Step 3 audit can review the chosen slice.

### Implementation Contract

```json
{
  "contract_version": 1,
  "implementation_paths": [
    {"path": "scripts/verify/cloudflare-api-worker-contract.mjs", "state": "proposed"},
    {"path": "src/features/enterprise/enterpriseApiContract.ts", "state": "actual"}
  ],
  "validation_commands": [
    {"id": "VAL-01", "argv": ["npm", "run", "test"], "cwd": ".", "expected_exit_code": 0, "expected_result": "Local tests exit 0 before the first route slice is implemented.", "timeout_seconds": 300, "network": "deny", "probe_tier": 1},
    {"id": "VAL-02", "argv": ["npm", "run", "typecheck"], "cwd": ".", "expected_exit_code": 0, "expected_result": "TypeScript exits 0 for the selected route-slice contract.", "timeout_seconds": 180, "network": "deny", "probe_tier": 1}
  ],
  "parent_signals": ["MP-PH2-AS-02"],
  "dependencies": {
    "depends_on": ["Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md"],
    "blocks": ["Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md"],
    "can_run_in_parallel_with": [],
    "activation_conditions": ["Step 3 audit marks this sub-plan READY or READY_WITH_WARNINGS"]
  },
  "outputs": ["cloudflare/api-worker.ts", "cloudflare/api-worker.test.ts", "scripts/verify/cloudflare-api-worker-contract.mjs", "docs/enterprise-hardening-ledger.md", "docs/enterprise-security-baseline.md"],
  "risk_class": "high",
  "risk_domains": ["authorization", "stateful_runtime", "personal_data", "cache"],
  "security_review_required": true
}
```
