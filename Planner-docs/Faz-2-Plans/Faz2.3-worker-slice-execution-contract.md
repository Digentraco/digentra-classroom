---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Faz 2.3 — Worker Slice Execution Contract

## 1. Context

This sub-phase turns the selected Worker route slice into a Step 4 implementation contract. It exists because route migration must be small and highly verified: every write route can affect tenant data, audit evidence, permissions, RLS, and production readiness.

## 2. Goal

Define the exact local implementation boundaries, validation commands, stop gates, and ledger requirements for the first Cloudflare/Hono write-route slice.

## 3. Description

The execution contract gives the next implementation goal a narrow path: read the selected Express route and domain helpers, add Hono route(s), keep production flags false, add negative tests, update route inventory expectations, update enterprise ledgers, and run focused validation. It explicitly blocks live deployment and production flag enablement.

## 4. Scope

- Hono route implementation plan for the selected first slice.
- Worker tests and route inventory update.
- Feature flag additions in Worker config if needed.
- Ledger/baseline docs update after material implementation.
- Local validation command sequence.
- Stop gates for live/external work.

## 5. Out of Scope

- Cloudflare deploy.
- Hyperdrive live probe.
- Production flag enablement.
- DigitalOcean deploy.
- Managed database promotion.
- Auth bootstrap/resource generation/provider dispatch migration.

## 6. Current Repository Evidence

`cloudflare/api-worker.ts` already contains moved write routes with production-disabled flags, tenant-data cache checks, Hyperdrive binding checks, tenant headers, session token hash authority, permission checks, transaction rollback, and narrow responses. `cloudflare/api-worker.test.ts` has focused route coverage. `scripts/verify/cloudflare-api-worker-contract.mjs` pins route counts and missing-write expectations.

Implementation evidence as of 2026-06-28: IMPL-001 migrated `PATCH /api/enterprise/launch-work-orders/:id`; IMPL-002 migrated `POST /api/enterprise/launch-work-orders/sla-review`; IMPL-003 migrated `POST /api/enterprise/launch-work-orders/sla-monitor`. All remain production-disabled by default and no live Cloudflare/DigitalOcean deployment was performed.

## 7. Planned Work Breakdown

- F2.3-01 — Read source behavior
  - Description: Inspect selected Express route and domain helper tests.
  - Output: behavior checklist for the route.
- F2.3-02 — Add Worker route
  - Description: Implement Hono handler with feature flag, validation, session authority, permission, RLS transaction, mutation, audit/evidence, rollback.
  - Output: `cloudflare/api-worker.ts` changes.
- F2.3-03 — Add negative tests
  - Description: Cover missing tenant, missing Hyperdrive, unsafe cache mode, invalid body/id, invalid session, permission denial, object/digest mismatch, SQL rollback, secret redaction.
  - Output: `cloudflare/api-worker.test.ts` changes.
- F2.3-04 — Update contract inventory
  - Description: Move route from expected missing list to Worker route list and update counts deliberately.
  - Output: `scripts/verify/cloudflare-api-worker-contract.mjs` changes.
- F2.3-05 — Update enterprise ledgers
  - Description: Record material migration in hardening ledger and security baseline.
  - Output: docs update with command evidence and route counts.

## 8. Acceptance Criteria

- The selected route(s) are production-disabled by default.
- Worker handler rejects unsafe tenant-data Hyperdrive cache mode.
- Worker handler rejects missing tenant header before mutation.
- Worker handler validates path/body before PostgreSQL mutation.
- Worker handler validates session token hash authority and required permission.
- PostgreSQL work runs in tenant-scoped transaction and rolls back on failure.
- Response is narrow and secret-free.
- `npm run test:unit -- cloudflare/api-worker.test.ts` passes.
- `npm run verify:cloudflare-api-worker` passes with deliberate count changes.
- `npm run typecheck` passes.
- Material docs/ledger updates are made and continuity passes.

## 9. Validation and Test Approach

Validation sequence for the future implementation goal:

1. `npm run test:unit -- cloudflare/api-worker.test.ts`
2. `npm run verify:cloudflare-api-worker`
3. `npm run typecheck`
4. `npm run verify:enterprise-security-baseline`
5. `npm run verify:enterprise-continuity-ledger`
6. `git diff --check`

Live validation is deferred. Cloudflare deployment, production flags, queue creation, and live Hyperdrive evidence require separate approval.

## 10. Dependencies and Sequencing

depends_on: Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md, Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md, and Step 3 audit approval.
blocks: none.
can_run_in_parallel_with: none.
activation_conditions: Step 3 audit is READY or READY_WITH_WARNINGS, selected route group is accepted, and no live external action is required.

The implementation goal should load only the selected sub-plan and source files needed for the slice to keep context manageable. Security review is required because the work touches authorization and tenant data.

## 11. Risks and Mitigations

- Risk: Handler diverges from Express behavior.
  - Impact: Inconsistent API semantics.
  - Mitigation: Use Express/domain tests as characterization evidence and preserve response envelope.
- Risk: Route count update masks missing route.
  - Impact: False migration progress.
  - Mitigation: Update expected missing and moved route lists in one focused diff and rerun contract.
- Risk: Production flag accidentally enables route.
  - Impact: Unproven Worker route could receive traffic.
  - Mitigation: Keep all new `ENABLE_WORKER_*` values false in config until live evidence phase.
- Risk: Docs update omitted.
  - Impact: Continuity ledger fails later.
  - Mitigation: Run continuity verifier before final summary.

## 12. Desired End State

The next implementation goal can execute a bounded Worker route migration slice locally, prove it with focused tests and contracts, update ledgers, and stop before external deployment.

## 13. Next Sub-Phase Transition Criteria

- Step 3 audit marks this sub-plan READY or READY_WITH_WARNINGS.
- Selected route group is accepted.
- Local worktree state is understood and unrelated changes are not overwritten.
- No live external action is required for implementation.

### Implementation Contract

```json
{
  "contract_version": 1,
  "implementation_paths": [
    {"path": "scripts/verify/cloudflare-api-worker-contract.mjs", "state": "proposed"},
    {"path": "src/features/enterprise/enterpriseApiContract.ts", "state": "actual"}
  ],
  "validation_commands": [
    {"id": "VAL-01", "argv": ["npm", "run", "test"], "cwd": ".", "expected_exit_code": 0, "expected_result": "Local tests exit 0 after the selected Worker slice is implemented.", "timeout_seconds": 300, "network": "deny", "probe_tier": 1},
    {"id": "VAL-02", "argv": ["npm", "run", "typecheck"], "cwd": ".", "expected_exit_code": 0, "expected_result": "TypeScript exits 0 after the selected Worker slice is implemented.", "timeout_seconds": 180, "network": "deny", "probe_tier": 1}
  ],
  "parent_signals": ["MP-PH2-AS-01", "MP-PH2-AS-02"],
  "dependencies": {
    "depends_on": ["Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md", "Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md"],
    "blocks": [],
    "can_run_in_parallel_with": [],
    "activation_conditions": ["Step 3 audit is complete", "selected route group is approved for local implementation", "no external deployment is required"]
  },
  "outputs": ["cloudflare/api-worker.ts", "cloudflare/api-worker.test.ts", "infra/cloudflare/wrangler.api.jsonc", "scripts/verify/cloudflare-api-worker-contract.mjs", "docs/enterprise-hardening-ledger.md", "docs/enterprise-security-baseline.md"],
  "risk_class": "high",
  "risk_domains": ["auth", "authorization", "stateful_runtime", "distributed_runtime", "cache", "personal_data", "deployment"],
  "security_review_required": true
}
```
