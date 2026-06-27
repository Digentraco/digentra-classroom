# Project Comprehension

codexqb_schema_version: 2

## 1. Understanding Goals and Competency Questions

| Question ID | Priority | Question | Answer criterion | Current answer |
| --- | --- | --- | --- | --- |
| CQ-01 | P0 | What is Digentra Classroom trying to become now? | User intent plus repo evidence identify the product target. | Enterprise-grade AI-assisted classroom resource and operations platform, not MVP. |
| CQ-02 | P0 | What is the runtime source of truth? | Source/docs identify one authority for production tenant state. | PostgreSQL is the intended production authority. |
| CQ-03 | P0 | What is the current API runtime transition? | Route/config evidence shows current and target runtimes. | Express is legacy origin; Hono Cloudflare Worker is target via Hyperdrive. |
| CQ-04 | P0 | How much Worker parity remains? | Current Worker verifier reports route counts. | 70 write routes remain missing from Worker parity. |
| CQ-05 | P0 | Are current checks enough for production launch? | Verifier outputs and docs distinguish local/static from live evidence. | No; live/protected evidence remains required. |
| CQ-06 | P1 | Which docs are living sources of truth? | Docs state update/resume rules and freshness. | `enterprise-security-baseline.md` and hardening ledger are living; old gap report is historical/stale in parts. |
| CQ-07 | P1 | What must never enter client/Worker/public config? | Security docs/config list forbidden secrets. | DB URLs, provider keys, backup keys, migration URLs, raw session secrets. |
| CQ-08 | P1 | How is mobile release governed? | Mobile runbook and app/EAS configs define evidence. | Bundle/package identity, SecureStore, HTTPS, no public secrets, store evidence. |
| CQ-09 | P1 | How is AI generation governed? | AI modules/docs define provider/jobs/budget/evidence flow. | Server-side providers, governed credentials, AI jobs/outbox/eval/observability. |
| CQ-10 | P2 | How is teacher-facing product value preserved? | Product brief and feature code map teacher resource workflows. | Needs explicit acceptance signals in Step 2, because enterprise docs dominate current work. |

## 2. Evidence Register and Confidence

| Evidence ID | Claim Type | Claim | Evidence source | Evidence type | Confidence | Freshness | Contradiction | Next probe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EV-01 | user_intent | Project is beyond MVP and should become enterprise-grade. | User instruction in current thread | user-confirmed | confirmed | current | none | Preserve in Step 2. |
| EV-02 | architectural | PostgreSQL is enterprise system of record. | `docs/enterprise-postgres-foundation.md`, `server/db` | source | confirmed | current | none | Refresh live promotion packet. |
| EV-03 | architectural | Express is legacy origin; Hono Worker is target. | `docs/enterprise-deployment.md`, `cloudflare/api-worker.ts` | source | confirmed | current | none | Route migration matrix. |
| EV-04 | behavioral | Worker contract currently passes. | `npm run verify:cloudflare-api-worker` | runtime | confirmed | current | none | Use report details for Step 2 route grouping. |
| EV-05 | behavioral | API contract has 141 endpoints and no missing client-facing refs. | `npm run verify:enterprise-api-contract` | runtime | confirmed | current | none | Keep contract after route changes. |
| EV-06 | behavioral | Baseline and continuity ledger pass. | `npm run verify:enterprise-security-baseline`, `npm run verify:enterprise-continuity-ledger` | runtime | confirmed | current | none | Keep as cold-start gate. |
| EV-07 | configuration | DigitalOcean Node API host path exists. | `.do/app.yaml`, `Dockerfile.api` | configuration | confirmed | current | Live deploy not verified | Protected deploy evidence probe. |
| EV-08 | configuration | Cloudflare edge/API Worker configs exist. | `wrangler.jsonc`, `wrangler.api.jsonc` | configuration | confirmed | current | Live edge not verified | Live edge evidence probe. |
| EV-09 | structural | Mobile release contract exists. | `docs/enterprise-mobile-release.md` | documentation | probable | current | Store evidence not verified | Confirm store targets. |
| EV-10 | historical | Older gap report is useful but partly stale. | `docs/enterprise-production-readiness-gap-report.md` and later ledger entries | history | probable | older | later commits closed some code gaps | Refresh gap status in Step 2. |

## 3. Domain-to-Code Trace Map

| Trace ID | Domain concept / feature | Entry points | Core implementation | State/data | Tests | Docs | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TRACE-01 | Resource generation | `POST /api/generate-resource`, `src/app/create.tsx` | `server/api/resourceGenerationRoutes.ts`, `src/features/resource-generation` | resources, AI safety, PDF/history | resource generation tests | `Digentra Classroom.md`, API contract | confirmed |
| TRACE-02 | Enterprise auth/session | enterprise auth routes, SSO callback | `server/enterprise/authorization.ts`, session cookie modules | `enterprise_sessions`, users, roles | auth/session tests, route auth verifier | authorization and baseline docs | confirmed |
| TRACE-03 | Enterprise API contract | `/api/enterprise/*` | `server/api/*Routes.ts`, `src/features/enterprise/enterpriseApiContract.ts` | PostgreSQL/file-backed transition | API contract verifier | API contract/coverage docs | confirmed |
| TRACE-04 | Worker migration | Hono Worker routes | `cloudflare/api-worker.ts`, `snapshotReadModel.ts`, queue adapter | PostgreSQL via Hyperdrive | Worker tests and contract | Cloudflare/deployment/hardening docs | confirmed |
| TRACE-05 | Database authority | DB release gates | `server/db`, migrations, production role bootstrap | PostgreSQL RLS/roles/evidence | DB verifiers/tests | Postgres foundation docs | confirmed |
| TRACE-06 | AI operations | AI routes, worker, provider calls | `server/ai`, provider adapters, outbox | AI jobs, model configs, credentials, outbox | AI provider/job/outbox tests | API/Postgres/observability docs | confirmed |
| TRACE-07 | Mobile release | EAS/App runtime | `app.json`, `eas.json`, mobile config/session code | SecureStore/session/public config | mobile release verifier, E2E | mobile release docs | probable |
| TRACE-08 | SecOps release | readiness workflow | `scripts/verify`, `.github/workflows` | SBOM, SARIF, signed artifacts, work reports | SecOps verifiers | SecOps provenance docs | confirmed |

## 4. Structure, Data, and Runtime Flow Model

Structural model:

- Client app: Expo web/mobile surfaces under `src/app` and `src/screens`.
- Client feature APIs: resource generation and enterprise API clients under `src/features`.
- Legacy API origin: Express route modules under `server/api`.
- Domain/control layer: enterprise workflows under `server/enterprise`.
- Data plane: PostgreSQL migrations, pools, verifiers, import/backup/restore under `server/db`.
- AI plane: provider adapters, jobs, outbox, worker, media, evaluation under `server/ai`.
- Edge/API Worker plane: Cloudflare edge router and Hono API Worker under `cloudflare`.
- Evidence plane: verifier scripts plus ignored `work/*.json` artifacts.

Runtime flow model:

1. Web/mobile user signs in through SSO/invitation/demo bootstrap depending on environment.
2. Browser receives HttpOnly signed session cookie; native mobile may store session proof in SecureStore.
3. Enterprise API requests carry tenant context and session proof.
4. Express or Worker route validates session/tenant/permission/object authority.
5. PostgreSQL RLS/session authority is the production control plane.
6. Domain workflow reads/writes tenant-scoped rows and append-only/digest-sealed evidence.
7. AI workflows use governed provider credentials, budget policy, jobs, outbox, and evidence.
8. Release and operations produce bounded `work/*.json` reports referenced by docs/ledgers.

## 5. Intended vs Implemented Architecture

| Relation ID | Intended relation | Source evidence | Status | Impact |
| --- | --- | --- | --- | --- |
| ARC-01 | PostgreSQL is production authority for enterprise state. | Postgres docs, migrations, runtime config, DB verifiers | convergent | Strong architecture direction; live proof still needed. |
| ARC-02 | Express is temporary legacy origin, not Worker strategy. | Deployment docs, Hono Worker config | convergent | Step 2 should continue strangler migration. |
| ARC-03 | Hono Worker should own production API routes after parity. | Cloudflare docs, Worker source, route inventory | divergent | 70 write routes still missing. |
| ARC-04 | Cloudflare owns front-door security and routing. | Edge router source/config, Cloudflare docs | convergent | Live zone/ruleset evidence remains open. |
| ARC-05 | Mobile must not store secrets or use demo production config. | Mobile docs, app/EAS config, verifier scripts | convergent | Store evidence and identity split need confirmation. |
| ARC-06 | Release claims require live/protected evidence. | Deployment/SecOps/baseline docs | convergent | Step 2 must label evidence tiers. |
| ARC-07 | Product remains structured classroom resource creation. | Original brief and resource-generation code | uncertain | Add product-quality acceptance signals because enterprise infrastructure dominates current evidence. |

## 6. Change History, Hotspots, and Ownership Signals

Recent history shows concentration in enterprise hardening:

- `4860a88c` backfilled enterprise continuity ledger.
- `04df783b` added database promotion refresh runner.
- `85cb022b` bounded database completion gates.
- Recent commits before that hardened scanner, UI E2E evidence, snapshot security, AI runtime smoke evidence, PostgreSQL authority, and Worker route migration.

Hotspots:

- `docs/enterprise-security-baseline.md` and `docs/enterprise-hardening-ledger.md` are high-churn planning/evidence ledgers.
- `cloudflare/api-worker.ts` and Worker tests are active migration hotspots.
- `server/db` and `scripts/verify` are active release-gate hotspots.
- `server/enterprise` and `server/api` contain the broadest behavioral surface.

Ownership signals are inferred from paths, not proven team ownership. Treat them as planning boundaries only.

## 7. Quality Attribute Scenarios and Tradeoffs

| Scenario ID | Source | Stimulus | Environment | Artifact | Expected response | Response measure | Tradeoff/Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| QAS-01 | Security | Request lacks valid signed session proof | Production API | Express/Worker route | Fail closed before domain work | 401/403, no mutation, audit-safe error | Strict auth can block misconfigured clients. |
| QAS-02 | Modifiability | Move next write route from Express to Worker | Local/CI | Hono Worker and tests | Add route with flags, negative tests, inventory update | Worker contract passes, missingWrites decrements intentionally | Route duplication during migration. |
| QAS-03 | Recoverability | Bad deployment needs rollback | Production | Cloudflare/DO/API artifacts | Use approved rollback artifact/version and forward DB migration rule | Rollback evidence exists and health recovers | DB rollback is forward-only. |
| QAS-04 | Operability | AI provider outage or cost anomaly | Production | AI provider/outbox/evidence | Failover/rollback/disable credential with evidence | Incident record, provider metrics, bounded retries | Failover can increase cost if unbounded. |
| QAS-05 | Privacy | Evidence packet is shared with procurement | Release review | `work/*.json`, operational records | No secrets/raw logs; only digests/bounded counts | Secret scan and evidence verifier pass | Too much redaction can reduce diagnosability. |

## 8. Open Hypotheses and Validation Probes

| Hypothesis ID | Type | Claim | Supporting evidence | Contradicting evidence | Confidence | Next probe |
| --- | --- | --- | --- | --- | --- | --- |
| HYP-01 | what | The highest-impact implementation path is finishing Worker write migration before production enablement. | Worker report shows 70 missing writes; deployment docs target Hono Worker. | Some live evidence could proceed for existing origin first. | probable | Step 2 route matrix plus decision on origin launch sequence. |
| HYP-02 | how | Managed PostgreSQL promotion refresh is the best first live probe if credentials are ready. | Recent commits added refresh runner and DB promotion gates. | Cloudflare or DO evidence may be more urgent depending on infra readiness. | tentative | Ask/verify credential readiness without exposing secrets. |
| HYP-03 | why | Product-quality risk is increasing because enterprise hardening dominates recent work. | Recent logs focus on DB/Worker/SecOps; original product brief is older. | Source still contains resource generation and PDF features. | probable | Add product acceptance checks in Step 2 and inspect current UX. |
| HYP-04 | what | The old gap report contains stale code-gap claims but useful live-evidence categories. | Later baseline entries close many P0/P1 code gaps. | Gap report still explicitly states not production-shippable. | confirmed | Step 2 should refresh each gap against current verifiers. |
| HYP-05 | how | Mobile preview/prod identity split may still be open. | Gap report P1-13 says split needed. | Mobile docs may have later coverage not fully audited here. | tentative | Run mobile release verifier and inspect app/EAS identity deltas in Step 2. |
