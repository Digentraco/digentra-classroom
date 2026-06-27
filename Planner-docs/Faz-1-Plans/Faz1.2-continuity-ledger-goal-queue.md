---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Faz 1.2 — Continuity Ledger Goal Queue

## 1. Context

The user wants goal chaining: when one goal finishes, the next useful local goal should be ready without losing context. CodexQB supports this through `Planing-Ledger.md` and Step 3/4 handoffs. This sub-phase turns the planning ledger into a durable queue while keeping external mutation approval boundaries intact.

## 2. Goal

Create a safe local goal queue that lets future Codex runs continue from the next ready planning or implementation slice while stopping before external deployments, credentials, or live provider changes.

## 3. Description

The sub-phase establishes a queue in `Planing-Ledger.md`: Step 3 audit first, then first local Worker write-route implementation after audit, then later live probes only with approval. This reduces context loss and avoids asking the user to restate the whole strategy after every goal.

## 4. Scope

- Ledger v3 creation.
- Planning run registration.
- Sub-plan status matrix.
- Next goal queue entries.
- Stop gate for external mutation and live credentials.
- Evidence expectations for future Step 4 summaries.

## 5. Out of Scope

- Committing or staging planner docs.
- Starting Step 3 audit inside this sub-plan.
- Implementing route migration.
- Running live deployment or credentialed probes.

## 6. Current Repository Evidence

No `Planner-docs/Planing-Ledger.md` existed before this Step 2 run. `references/planning-ledger.md` recommends Ledger v3 headings and Step 4 implementation summaries. `Planner-docs/Main-Planing.md` identifies high token/context risk and recommends subagents for Step 2.

## 7. Planned Work Breakdown

- F1.2-01 — Create ledger shell
  - Description: Create v3 headings and planning run registry.
  - Output: `Planner-docs/Planing-Ledger.md`.
- F1.2-02 — Register active sub-plans
  - Description: Add Phase 1 and Phase 2 detailed sub-plans to the status matrix.
  - Output: status rows with planning draft and execution readiness.
- F1.2-03 — Add next-goal queue
  - Description: Record Step 3 audit, first Worker implementation, validation, and live-probe blockers.
  - Output: queue rows under Open Decisions and Follow-Ups.

## 8. Acceptance Criteria

- When `Planner-docs/Planing-Ledger.md` is opened, it loads with Ledger v3 headings.
- When the planning run table is reviewed, it lists Step 1 and Step 2 planning runs.
- When the sub-plan matrix is reviewed, it lists every active Step 2 sub-plan.
- When the queue is reviewed, it distinguishes local tasks from approval-gated live probes.
- External mutations must not be marked ready without approval.

## 9. Validation and Test Approach

- CodexQB validator in Step 2 strict mode.
- `git status --short -- Planner-docs` to confirm only planner files changed.
- Manual review that queue entries do not contain secrets or live credentials.

## 10. Dependencies and Sequencing

depends_on: Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md and Planner-docs/Sub-Planing-Index.md.
blocks: Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md until the next-goal queue is explicit.
can_run_in_parallel_with: none.
activation_conditions: Step 2 index exists and the user has approved goal chaining as a workflow.

This sub-plan should be read before every future goal continuation. Goal-mode risk is medium because ledger drift can misdirect later implementation.

## 11. Risks and Mitigations

- Risk: Goal queue starts live external actions automatically.
  - Impact: Unapproved mutations or credential use.
  - Mitigation: Mark live probes blocked until explicit user approval.
- Risk: Ledger becomes another stale doc.
  - Impact: Future goals repeat work.
  - Mitigation: Step 4 must append concise summaries after verified slices.
- Risk: Queue bypasses Step 3 audit.
  - Impact: Implementation begins with unaudited plans.
  - Mitigation: First queue item is Step 3 audit.

## 12. Desired End State

The project has a reliable local continuation queue. When a goal completes, the next local planning or implementation goal can be selected from `Planing-Ledger.md`; live/external work still pauses for approval.

## 13. Next Sub-Phase Transition Criteria

- `Planing-Ledger.md` is valid.
- Step 2 index references the queue.
- Step 3 audit is the first queued next goal.
- No live probe is marked ready without approval.

### Implementation Contract

```json
{
  "contract_version": 1,
  "implementation_paths": [
    {"path": "src/features/enterprise/enterpriseApiContract.ts", "state": "actual"},
    {"path": "scripts/verify/enterprise-continuity-ledger-contract.mjs", "state": "actual"}
  ],
  "validation_commands": [
    {"id": "VAL-01", "argv": ["npm", "run", "typecheck"], "cwd": ".", "expected_exit_code": 0, "expected_result": "TypeScript exits 0 while planner-only docs remain source-code neutral.", "timeout_seconds": 180, "network": "deny", "probe_tier": 1},
    {"id": "VAL-02", "argv": ["npm", "run", "test"], "cwd": ".", "expected_exit_code": 0, "expected_result": "Local tests exit 0 after the planning queue is documented.", "timeout_seconds": 300, "network": "deny", "probe_tier": 1}
  ],
  "parent_signals": ["MP-PH1-AS-01"],
  "dependencies": {
    "depends_on": ["Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md"],
    "blocks": ["Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md"],
    "can_run_in_parallel_with": [],
    "activation_conditions": ["Planner-docs/Sub-Planing-Index.md exists"]
  },
  "outputs": ["docs/enterprise-security-baseline.md"],
  "risk_class": "medium",
  "risk_domains": ["deployment", "credential"],
  "security_review_required": true
}
```
