# Project Autopsy

## 1. Executive Summary

Digentra Classroom is an existing, highly built project with meaningful product, backend, database, mobile, deployment, and security evidence. It is no longer close to a first MVP. The strongest evidence is the combination of source structure, 141-route enterprise API contract, large PostgreSQL migration set, Hono Cloudflare Worker migration, CI readiness workflow, extensive verification scripts, and living enterprise ledgers.

The repository's current maturity is uneven but advanced. Local/static/CI contract maturity is high. Production live maturity is still partial because the final proof depends on real protected environments: managed PostgreSQL promotion evidence, DigitalOcean deployment evidence, Cloudflare live edge evidence, live IdP/JWKS evidence, runtime E2E evidence, signed artifact evidence, observability evidence, and mobile store evidence.

The main technical gap is not lack of code volume. The main gap is execution truth. Express/Node still carries broad API behavior while Cloudflare Hono Worker migration is in progress. PostgreSQL is the intended enterprise authority and has extensive controls, but live production authority still needs final provider-backed evidence. Documentation and verifiers are strong, but Step 2 must distinguish "contract exists" from "live production proof exists."

The most important planning implication is that Step 2 should not restart from the original MVP brief. It should plan from the current enterprise hardening state: preserve product value, close route migration and live evidence gaps, keep ledgers current, and build release confidence through small verified slices.

Step 2 must also avoid turning infrastructure into the product. The original durable value is structured, classroom-ready educational resource creation. Enterprise controls should make that reliable for schools and districts, not obscure it.

## 2. Reviewed Sources

Commands and probes reviewed:

- `git status --short --branch`
- `git log --oneline -8`
- Markdown inventory and heading scans across the project docs
- `npm run typecheck`
- `npm run verify:enterprise-security-baseline`
- `npm run verify:enterprise-continuity-ledger`
- `npm run verify:cloudflare-api-worker`
- `npm run verify:enterprise-api-contract`
- file-name-only secret/credential surface discovery
- bounded placeholder/stub/demo/fallback discovery

Main plan path reviewed:

- `Planner-docs/Main-Planing.md`

Important docs reviewed:

- `Digentra Classroom.md`
- `docs/enterprise-security-baseline.md`
- `docs/enterprise-hardening-ledger.md`
- `docs/enterprise-api-contract.md`
- `docs/enterprise-api-coverage.md`
- `docs/enterprise-authorization.md`
- `docs/enterprise-cloudflare-production.md`
- `docs/enterprise-deployment.md`
- `docs/enterprise-mobile-release.md`
- `docs/enterprise-observability.md`
- `docs/enterprise-postgres-foundation.md`
- `docs/enterprise-production-readiness-gap-report.md`
- `docs/enterprise-secops-provenance.md`

Manifests and configs reviewed:

- `package.json`
- `Dockerfile.api`
- `docker-compose.yml`
- `.do/app.yaml`
- `wrangler.jsonc`
- `wrangler.api.jsonc`
- `.github/workflows/enterprise-readiness.yml`
- `.env.production.example` as a referenced production contract, without copying secret values

Service/package folders reviewed:

- `src/app`
- `src/screens`
- `src/features`
- `server/api`
- `server/enterprise`
- `server/ai`
- `server/db`
- `server/config`
- `cloudflare`
- `scripts/verify`
- `scripts/smoke`
- `scripts/e2e`

Planner-docs history:

- No prior `Planner-docs/Planing-Ledger.md`, `Planner-docs/Project-Ontology.md`, or `Planner-docs/Project-Comprehension.md` existed before this run.

## 3. Project Areas and Ownership Boundaries

| Area | Observed paths | Likely responsibility | Maturity/readiness signal | Boundary issue |
| --- | --- | --- | --- | --- |
| Product brief and teacher value | `Digentra Classroom.md`, `src/features/resource-generation`, PDF templates | Structured education resource creation and print-ready output | Original brief and implemented feature paths exist | Brief is historical MVP-era; current enterprise plan must preserve but not obey MVP scope |
| Expo web/mobile app | `src/app`, `src/screens`, `app.json`, `eas.json` | Web/mobile navigation, admin/teacher workflows, release config | Many enterprise screens and mobile release verifier | Store/live release evidence still needs real provider proof |
| Enterprise API origin | `server/api`, `server/enterprise`, `server/middleware` | Express API, auth, domain workflows, route contracts | 141 route contract, auth/object/webhook/rate gates | Express remains legacy origin during Worker strangler migration |
| Cloudflare edge | `cloudflare/edge-router.ts`, `wrangler.jsonc` | Front door, allowed hosts, CORS, tenant header, security headers | Edge preview smoke and deployment policy docs | Live zone/ruleset/traffic evidence still approval-gated |
| Cloudflare API Worker | `cloudflare/api-worker.ts`, `wrangler.api.jsonc`, Worker tests | Hono Worker API runtime target through Hyperdrive | `verify:cloudflare-api-worker` passed; 71 moved routes, 70 missing writes | Remaining writes need migration/retire/internalize decisions |
| PostgreSQL authority | `server/db`, migrations, DB verifiers | Enterprise system of record, RLS, roles, backup/restore | Extensive migrations and completion/promotion gates | Managed production evidence still distinct from local/CI evidence |
| AI operations | `server/ai`, AI routes, provider adapters | Gemini/OpenAI/fal providers, jobs, media, outbox, worker | Provider resilience, eval, outbox, evidence scripts | Live credential/provider behavior still needs runtime evidence |
| SecOps/release evidence | `scripts/verify`, `.github/workflows`, SecOps docs | SBOM, SARIF, scanner, signed artifacts, incident drills | Many verifiers wired into baseline | Final signed/live manifests must be collected from real targets |
| Docs and ledgers | `docs/*.md` | Durable source of truth and runbooks | Baseline and continuity gates pass | Some docs are historical/stale; Step 2 must classify freshness |

## 4. Feature Inventory

Implemented or strongly evidenced:

- Guided resource generation product model and schema/prompt concept.
- Expo web/mobile application with many enterprise screens.
- Express enterprise API with 141 generated contract endpoints.
- PostgreSQL schema, migrations, RLS posture, role separation, idempotency, audit, operational records, AI governance, and backup/restore verification.
- Hono Cloudflare API Worker with strict route inventory, Hyperdrive binding contract, queue boundary, snapshot boundary, and tests.
- Cloudflare edge router for front-door policy.
- Enterprise authorization gates, signed session cookie contract, object authorization, webhook replay defense, and route auth verification.
- DigitalOcean App Platform API service contract and Docker API artifact path.
- Mobile release contract for app identity, SecureStore, HTTPS transport, and store evidence.
- SecOps provenance, SAST/SARIF, scanner, signed artifact, incident drill, and Cloudflare protected deployment verifier contracts.

Partial/skeleton:

- Cloudflare Worker write-route migration is partial: current report shows 141 canonical routes, 75 Worker declarations, 78 effective Worker routes, 71 moved routes, and 70 missing write routes.
- Queue producer/consumer and AI provider dispatch in Worker are feature-flagged and production-disabled until live evidence and provider-safe handoff are proven.
- DigitalOcean and Cloudflare protected deployments have strong contracts, but the autopsy did not verify real deployment execution.
- Mobile store release evidence is schema-defined, but real App Store/Play promotion evidence was not verified.
- Observability evidence is schema-defined, but real production observability provider workspace evidence was not verified.

Planned but not evidenced in this pass:

- Full customer-facing production release.
- Final Express retirement/internalization.
- Real Cloudflare zone/ruleset automation against production.
- Store console promotion packets.
- Real signed artifact manifests from all final targets.

Missing or unclear:

- Product acceptance criteria for the teacher-facing resource experience at enterprise maturity.
- A compact current route-migration backlog grouped by business domain.
- A current human decision record for which routes should migrate to Worker vs remain internal.
- Explicit preview vs production mobile identity split status beyond the gap report references.

## 5. Placeholder, Stub, and Skeleton Analysis

The repository contains intentional placeholder/demo/fallback language in docs, tests, local flows, and feature flags. Most of it appears policy-aware rather than accidental. Examples include production denial of demo sessions, local JSON/file fallback restrictions, local/mock fallback fencing, and Worker flags defaulting to disabled.

Delivery-blocking placeholder class:

- `wrangler.api.jsonc` keeps many `ENABLE_WORKER_*` flags set to `"false"`. This is correct for safety, but it means Step 2 must not treat Worker code presence as production-enabled behavior.
- `docs/enterprise-production-readiness-gap-report.md` still records gaps such as Cloudflare live proof, DigitalOcean protected deployment execution, and mobile/store evidence. Some entries are stale because later commits closed code-level gaps, but the live-evidence theme remains valid.
- The Worker route inventory reports 70 missing write routes. This is the clearest current skeleton/partial implementation signal.

Harmless or test-only class:

- `vi.stubGlobal`, mocks, and test fixtures appear in Worker/edge tests and are expected.
- Demo session language appears heavily in security docs because production denial and demo-boundary tests are explicit controls.

Step 2 remediation:

- Treat disabled flags and demo/fallback references as findings to classify, not automatic bugs.
- For each partial route or feature flag, decide whether Step 4 should migrate, retire, internalize, or leave blocked pending live infrastructure.
- Keep negative tests for every removed fallback and every newly enabled production route.

## 6. Technical Debt and Maintenance Risks

The biggest maintenance risk is documentation volume and freshness. The docs are valuable, but some are living ledgers and others are historical gap reports. Future agents can easily follow stale sections unless Step 2 establishes a freshness rule: `docs/enterprise-security-baseline.md` and current verifier outputs win over older gap report prose.

The second risk is dual runtime complexity. Express, Hono Worker, Cloudflare edge, DigitalOcean origin, Expo web/mobile, and PostgreSQL authority are all active concepts. This is manageable only if ownership boundaries remain explicit and route inventory gates stay strict.

The third risk is over-reliance on source-token contracts. The repo has many strong behavior tests, but some release surfaces necessarily start as static or manifest checks. Step 2 should require behavior/live evidence labels so static checks do not masquerade as production proof.

The fourth risk is product drift. Enterprise hardening has become the dominant working mode. The teacher-facing resource quality, PDF/print experience, classroom workflow ergonomics, and school value proposition need explicit phase acceptance signals or they may lag behind platform controls.

Oversized files and ledgers are also a context risk. `docs/enterprise-hardening-ledger.md` is large enough that future planning should rely on compact comprehension maps and targeted `rg` probes rather than reading the whole ledger every time.

## 7. Broken or Missing Integrations

External production integrations are mostly contract-defined rather than verified in this autopsy:

- DigitalOcean App Platform API deploy path exists, but real protected deploy evidence was not verified.
- Cloudflare protected deployment and live edge evidence contracts exist, but real production route observation was not verified.
- Hyperdrive binding contract exists and Worker config is wired, but real live Hyperdrive behavior was not verified here.
- Managed PostgreSQL promotion refresh exists, but this autopsy did not run it against managed production-candidate credentials.
- IdP/JWKS live evidence is required by docs, but real IdP execution was not verified.
- Gemini/OpenAI/fal provider paths are governed, but live provider runtime/cost/failover evidence was not verified.
- App Store/Play evidence schema exists, but real store promotion evidence was not verified.
- Observability provider/dashboard/alert evidence is required, but real provider workspace evidence was not verified.

Internal integration boundaries are stronger:

- API contract and client references are in sync.
- Worker contract passes.
- Baseline and continuity gates pass.
- PostgreSQL authority is deeply modeled in source and docs.

## 8. Test, CI, and Validation Gaps

Observed validation strengths:

- `npm run typecheck` passed.
- `npm run verify:enterprise-security-baseline` passed.
- `npm run verify:enterprise-continuity-ledger` passed.
- `npm run verify:cloudflare-api-worker` passed with 7/7 checks.
- `npm run verify:enterprise-api-contract` passed with 141 endpoints and no missing client-facing references.
- Package scripts expose extensive unit, smoke, E2E, Cloudflare, database, mobile, SecOps, signed artifact, and release gates.
- `.github/workflows/enterprise-readiness.yml` runs a PostgreSQL release gate, Worker checks, scanners, and protected deployment paths.

Validation gaps:

- The autopsy did not run the full `npm run verify:enterprise`, `npm run audit`, or live managed database promotion refresh.
- Current live production evidence was not verified for Cloudflare, DigitalOcean, IdP/JWKS, mobile store, signed artifacts, observability, or runtime E2E.
- Route migration still has 70 missing writes, so Worker parity is incomplete.
- The older production gap report still lists some code-level gaps that may now be closed; Step 2 should refresh gap status from current verifiers.

Suggested Step 2 gates:

- Always start from `typecheck`, baseline, continuity, API contract, and Worker contract.
- Add route-delta generation before planning each Worker migration group.
- Label each acceptance signal as `static`, `unit`, `local smoke`, `CI`, `staging`, or `live production`.

## 9. Security, Secret, and Governance Findings

The project has a strong secret and governance posture in docs and contracts. Worker bindings forbid raw database URLs, provider keys, migration URLs, backup encryption keys, and session secrets. Mobile public config forbids provider/database secrets. SecOps scans cover high-confidence secrets, private keys, provider keys, credential URLs, and populated sensitive env assignments. Operational evidence is expected to remain redacted, bounded, and digest-pinned.

The file-name-only secret surface scan found many files that intentionally mention tokens, credentials, and secrets, including docs, verifiers, tests, Worker code, provider code, mobile config, and `.env.production.example`. This is not itself a finding because values were not printed and the project has a dedicated secret scanner gate. Step 2 should preserve the rule that secret-bearing line output is avoided unless a dedicated redacting scanner is used.

Governance boundaries are clear: production deploys, Cloudflare changes, managed database promotion, credential rotation, store release, signed artifact acceptance, live IdP/JWKS cutover, and customer-facing launch need human approval and protected evidence.

The main security risk is live drift: a contract can be green while a real provider environment is misconfigured. Step 2 should therefore plan live probes as first-class security work, not deployment chores.

## 10. Operational Readiness and Observability

Operational readiness is strong in source contracts but incomplete in live proof. `/health`, `/ready`, and `/metrics` are documented; `/metrics` requires `ENTERPRISE_METRICS_ACCESS_TOKEN` in production; readiness covers auth/session, SSO, AI providers, outbox, worker, metrics, enterprise state, and database posture.

Database operations readiness is unusually mature: backup, encrypted backup, restore drill, operations evidence archive, AI operations archive, role drill, RLS, and promotion evidence are all modeled. The remaining question is whether the latest managed production-candidate packet has been refreshed and approved.

Cloudflare operations readiness includes WAF, rate limit, edge preview smoke, protected deployment evidence, live edge evidence, route/rollback evidence, and Hyperdrive rules. The remaining question is real production zone/route execution.

Release operations readiness includes SBOM, SARIF, scanners, signed artifacts, incident drills, and protected workflow wiring. The remaining question is artifact evidence from final targets.

## 11. Alignment Analysis with the Main Plan

Supported main-plan assumptions:

- The project is enterprise-grade and far beyond MVP.
- PostgreSQL is the authoritative enterprise data plane.
- Express is the legacy origin and Hono Worker is the migration target.
- Cloudflare is the front door and API Worker runtime target.
- DigitalOcean App Platform is the temporary/selected Node API host path.
- Live evidence is the main remaining production-readiness boundary.

Weak or unverified assumptions:

- The exact current managed DigitalOcean PostgreSQL production-candidate state was not live-verified in this run.
- The exact production Cloudflare zone/ruleset state was not live-verified.
- Store accounts and mobile promotion ownership were not confirmed.
- Some entries in the older gap report may be stale and need refresh from current contracts.

Step 2 must not ignore:

- 70 remaining Worker write routes.
- Live-vs-static evidence separation.
- Product value and teacher-facing workflow quality.
- Human approval boundaries for external mutations.
- Documentation freshness classification.

## 12. Autopsy Feedback for Step 2

Phase 1 feedback:

- Create a source freshness map: living ledgers, runbooks, stale gap report, generated evidence, and CodexQB artifacts.
- Preserve cold-start commands from the enterprise baseline.

Phase 2 feedback:

- Build a current Worker route migration matrix from `verify:cloudflare-api-worker` output.
- Group remaining writes by domain and risk: identity/access, roster, learning, governance, launch ops, AI, reporting, mobile-facing flows.
- For each route, require feature flag, negative tests, RLS/session authority, rollback behavior, and response allow-list.

Phase 3 feedback:

- Treat managed PostgreSQL promotion refresh as a separate approval-gated validation slice.
- Keep database role isolation and backup/restore evidence separate from application release evidence.

Phase 4 and 5 feedback:

- Plan DigitalOcean and Cloudflare evidence as separate paths: Node origin proof vs edge/API Worker proof.
- Do not collapse Express origin evidence into Worker readiness.

Phase 6 and 7 feedback:

- Plan live SSO/session/runtime E2E and AI provider evidence with secret-safe manifests before enabling production traffic assumptions.

Phase 8 feedback:

- Verify whether preview/prod mobile identity split is still open.
- Preserve SecureStore, HTTPS-only, no public secrets, and store evidence contracts.

Phase 9 and 10 feedback:

- Treat signed artifacts, observability, incident drill, and rollback rehearsal as launch blockers, not polish.

## 13. Priority Fix and Planning Signals

- AUTOPSY-P0-01 — Separate live proof from contract proof
  - Impact: Prevents premature production readiness claims.
  - Evidence: `docs/enterprise-security-baseline.md`, `docs/enterprise-deployment.md`, `docs/enterprise-production-readiness-gap-report.md`, live evidence verifier scripts.
  - Step 2 impact: Every sub-plan acceptance criterion must state evidence tier.

- AUTOPSY-P0-02 — Close or explicitly classify remaining Worker write routes
  - Impact: Express retirement/internalization cannot be planned safely while 70 writes remain unmigrated.
  - Evidence: `work/cloudflare-api-worker-contract-report.json`, `cloudflare/api-worker.ts`, `docs/enterprise-hardening-ledger.md`.
  - Step 2 impact: Route migration matrix must be an early sub-plan.

- AUTOPSY-P1-01 — Preserve product value during enterprise hardening
  - Impact: Infrastructure progress can outpace teacher-facing usefulness.
  - Evidence: `Digentra Classroom.md`, `src/features/resource-generation`, PDF template paths, enterprise UI screens.
  - Step 2 impact: Add product-quality acceptance signals to platform phases.

- AUTOPSY-P1-02 — Classify stale vs living docs
  - Impact: Older gap report sections can mislead future runs.
  - Evidence: `docs/enterprise-production-readiness-gap-report.md` date and later ledger completions in `docs/enterprise-security-baseline.md`.
  - Step 2 impact: Create freshness and precedence rules for planning evidence.

- AUTOPSY-P1-03 — Plan external mutations as approval-gated probes
  - Impact: Live Cloudflare, DigitalOcean, managed DB, store, and credential actions are high-risk.
  - Evidence: deployment, Cloudflare, mobile, SecOps, and Postgres runbooks.
  - Step 2 impact: Sub-plans must include explicit human approval gates before external mutation.

- AUTOPSY-P2-01 — Reduce future context load
  - Impact: Large ledgers make future sessions slow and error-prone.
  - Evidence: Markdown inventory and `docs/enterprise-hardening-ledger.md` size.
  - Step 2 impact: Use `Project-Comprehension.md` as compact evidence map.
