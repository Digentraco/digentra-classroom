---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Faz 1.1 — Planning Source Freshness

## 1. Context

This sub-phase belongs to Phase 1, Planning Baseline and Evidence Normalization. Digentra Classroom has unusually rich docs and ledgers, but not all documents have the same freshness. The enterprise security baseline and hardening ledger are living sources; the production readiness gap report is older and partly stale; `work/*.json` files are evidence outputs rather than durable ledgers.

## 2. Goal

Create and preserve a reliable source-precedence model so future Step 3 and Step 4 goals can choose implementation work from current evidence instead of stale prose.

## 3. Description

This sub-phase plans source freshness and cold-start validation. It solves the risk that a future agent reads the old gap report or a generated `work/` artifact as source of truth. The first useful slice is to keep the CodexQB artifacts validated and re-run the enterprise baseline plus continuity ledger before selecting implementation work.

## 4. Scope

- Classify planning sources as living, supporting, historical, generated evidence, or open hypothesis.
- Preserve `docs/enterprise-security-baseline.md` as the current enterprise source of truth.
- Preserve `docs/enterprise-hardening-ledger.md` as detailed implementation history.
- Treat `docs/enterprise-production-readiness-gap-report.md` as historical gap input.
- Treat `work/*.json` as generated evidence requiring fresh command provenance.
- Keep `Planner-docs/Project-Comprehension.md` as compact future context.

## 5. Out of Scope

- Editing source code.
- Updating enterprise docs outside `Planner-docs`.
- Running live provider or deployment probes.
- Rewriting the main plan.

## 6. Current Repository Evidence

`Planner-docs/Main-Planing.md` identifies 10 phases and calls out documentation freshness risk. `Planner-docs/Autopsy.md` flags documentation volume and stale/living source confusion as a P1 planning risk. `docs/enterprise-security-baseline.md` documents the cold-start resume protocol and requires baseline plus continuity verification before trusting the ledger.

## 7. Planned Work Breakdown

- F1.1-01 — Define source precedence
  - Description: Record which source wins when docs conflict.
  - Output: Step 2 index source-precedence notes.
- F1.1-02 — Preserve cold-start gates
  - Description: Keep typecheck, security baseline, continuity ledger, API contract, and Worker contract as planning gates.
  - Output: validation command list in Step 3/4 handoff.
- F1.1-03 — Mark stale evidence
  - Description: Ensure older gap report claims are refreshed against current verifiers before implementation.
  - Output: decision register entry and validation checklist.

## 8. Acceptance Criteria

- When Step 3 reads the index, it identifies which optional sources were used.
- When generated `work/` reports are referenced, the plan does not treat them as source-of-truth ledgers.
- When the continuity ledger is opened, it records this Step 2 run.
- When validator output is reviewed, it reports zero secret findings.
- Future implementation goals can identify the first local verification commands without rereading every Markdown file.

## 9. Validation and Test Approach

- Document validation: `python3 /home/developer/.codex/plugins/cache/codexqb/codexqb/0.3.0/skills/codexqb/scripts/validate_planner_docs.py --root . --mode step2 --strict`
- Local baseline: `npm run typecheck`
- Ledger baseline: `npm run verify:enterprise-security-baseline`
- Continuity baseline: `npm run verify:enterprise-continuity-ledger`
- Artifact boundary: no live or networked mutation.

## 10. Dependencies and Sequencing

depends_on: Planner-docs/Main-Planing.md, Planner-docs/Autopsy.md, Planner-docs/Project-Ontology.md, and Planner-docs/Project-Comprehension.md.
blocks: Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md until the source-precedence rule is stable.
can_run_in_parallel_with: Planner-docs/Faz-1-Plans/Faz1.2-continuity-ledger-goal-queue.md.
activation_conditions: Step 1 and Autopsy artifacts exist and current verifier evidence can be refreshed locally.

This sub-plan should run before route-migration implementation because route selection depends on current ledgers and verifier outputs. Goal-mode risk is medium. A readiness auditor subagent is useful but not required.

## 11. Risks and Mitigations

- Risk: Future goals use stale gap report claims.
  - Impact: Duplicate or misordered work.
  - Mitigation: Require current verifier evidence before implementation.
- Risk: Generated evidence is treated as durable memory.
  - Impact: Stale `work/` output can mislead launch decisions.
  - Mitigation: Re-run relevant commands before relying on reports.
- Risk: Planning docs drift from enterprise ledgers.
  - Impact: Step 4 may implement wrong slice.
  - Mitigation: Update `Planing-Ledger.md` after verified slices.

## 12. Desired End State

Future Codex goals have a compact source-precedence model and can resume from `Sub-Planing-Index.md`, `Planing-Ledger.md`, and current verifier outputs without redoing the full repository autopsy.

## 13. Next Sub-Phase Transition Criteria

- Step 2 validator passes.
- `Planing-Ledger.md` exists.
- No source files outside `Planner-docs` changed.
- Baseline and continuity commands are known and ready to run.

### Implementation Contract

```json
{
  "contract_version": 1,
  "implementation_paths": [
    {"path": "src/features/enterprise/enterpriseApiContract.ts", "state": "actual"},
    {"path": "scripts/verify/enterprise-continuity-ledger-contract.mjs", "state": "actual"}
  ],
  "validation_commands": [
    {"id": "VAL-01", "argv": ["npm", "run", "typecheck"], "cwd": ".", "expected_exit_code": 0, "expected_result": "TypeScript exits 0 without new planner-induced errors.", "timeout_seconds": 180, "network": "deny", "probe_tier": 1},
    {"id": "VAL-02", "argv": ["npm", "run", "test"], "cwd": ".", "expected_exit_code": 0, "expected_result": "Local test runner exits 0 for the current workspace.", "timeout_seconds": 300, "network": "deny", "probe_tier": 1}
  ],
  "parent_signals": ["MP-PH1-AS-01", "MP-PH1-AS-02"],
  "dependencies": {
    "depends_on": [],
    "blocks": ["Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md"],
    "can_run_in_parallel_with": ["Planner-docs/Faz-1-Plans/Faz1.2-continuity-ledger-goal-queue.md"],
    "activation_conditions": ["Planner-docs/Main-Planing.md exists and Step 1 validator passes"]
  },
  "outputs": ["docs/enterprise-security-baseline.md", "docs/enterprise-hardening-ledger.md"],
  "risk_class": "medium",
  "risk_domains": ["stateful_runtime", "deployment"],
  "security_review_required": true
}
```
