# Digentra Classroom Enterprise Production Readiness Gap Report

Date: 2026-06-22
Status: Not production-shippable
Scope: Backend API, PostgreSQL, web, mobile, AI runtime, Cloudflare, CI/CD, release evidence, security operations

This report is the upfront production gap map for Digentra Classroom. It is not
a replacement for the hardening ledger; it is the domain-by-domain launch plan
used to avoid rediscovering blockers during implementation.

## Method

The audit used five parallel read-only domain reviews:

- Backend/API/Auth/AI runtime
- PostgreSQL/migrations/RLS/backup/restore
- Web/mobile frontend and release posture
- Deployment/Cloudflare/CI/secrets/observability
- Test, evidence, and contract quality

## Executive Verdict

The repository contains a large amount of enterprise hardening work, but it is
not yet production-ready. The core reason is not a lack of tests or schemas. The
core reason is that real production authority is not consistently enforced:

- `NODE_ENV=production` does not make every subsystem fail closed.
- The production API target is Cloudflare API Worker + Hono + Hyperdrive; the
  legacy Node/Express API is no longer a production deploy target.
- Cloudflare deployment is still dry-run/evidence-oriented, not a proven traffic
  promotion path.
- Protected release now requires a production database release evidence job, but
  current-env, live edge, runtime E2E, and mobile/store evidence still need the
  same live-provider enforcement.
- Web/mobile production API origins now fail closed in code and release gates,
  while SSO handoff, store evidence, and live edge/runtime evidence still need
  the same protected-provider proof.
- AI credential governance exists in data/control paths, but provider calls can
  still use global process environment credentials.

## P0 Launch Blockers

These must be closed before any real production or customer-facing pilot beyond
controlled internal testing.

| ID | Domain | Blocker | Evidence | Required Closure |
| --- | --- | --- | --- | --- |
| P0-01 | Runtime config | Code-closed for split production predicates: `classifyProductionRuntime()` is now the central boot/readiness authority, and `loadRuntimeConfig()` plus enterprise runtime readiness consume the same named requirement list for PostgreSQL state, signed/PostgreSQL sessions, SSO/JWT tenant authority, Gemini/OpenAI/fal provider posture, AI outbox, worker polling, metrics, CORS, shared rate limiting, and Cloudflare WAF posture. | `02e6f05`, `server/config/productionRuntime.ts`, `server/config/runtimeConfig.ts`, `server/api/enterpriseRuntimeReadiness.ts`, `scripts/verify/enterprise-production-config-contract.mjs` | Keep `verify:enterprise-production-config`, focused runtime/readiness behavior tests, typecheck, lint, security baseline, and continuity ledger green. Final release still requires protected current-env evidence plus live DB, SSO/JWKS, AI provider, Cloudflare edge, and runtime E2E evidence under P0-02/P0-04/P0-05/P0-11. |
| P0-02 | Secrets/env | Code-closed for production secret injection enforcement: local `.env` loading is limited to developer commands, production/test runtimes refuse auto-loading, `verify:enterprise-production-config:env` rejects placeholder/empty production secrets including Gemini and restore-admin database credentials, and the protected Cloudflare production deployment job maps GitHub environment secrets/vars into the job env and runs the current-env gate before deployment evidence can pass. The workflow policy now lives in a focused module with YAML behavior tests instead of being embedded in the large verifier. | `7f04a60`, `934d450`, `server/config/loadLocalEnv.ts`, `scripts/verify/enterprise-production-config-contract.mjs`, `scripts/verify/production-current-env-workflow-policy.mjs`, `.github/workflows/enterprise-readiness.yml`, `scripts/verify/cloudflare-protected-deployment-contract.mjs`, `server/enterprise/cloudflareProtectedDeploymentContract.test.ts`, `server/enterprise/productionCurrentEnvWorkflowPolicy.test.ts` | Keep `verify:enterprise-production-config`, `verify:cloudflare-protected-deployment`, focused protected deployment and current-env workflow policy tests, typecheck/lint, security baseline, and continuity ledger green. Final live closure is executing the protected production workflow with the real GitHub environment secrets, managed PostgreSQL, IdP/JWKS, AI provider keys, Cloudflare live-edge evidence, runtime E2E evidence, and mobile/store evidence. |
| P0-03 | Backend deploy | Code-closed for production runtime direction: `package.json` no longer exposes Node/Express `start:api`, Docker API image, image scan, or DigitalOcean Node API verifier commands as production scripts; the protected workflow no longer has a DigitalOcean API deploy job; signed artifact evidence now models `cloudflare_api_worker`; and database-completion gates execute the Cloudflare API Worker contract instead of the Node API artifact contract. | `package.json`, `.github/workflows/enterprise-readiness.yml`, `scripts/verify/enterprise-signed-artifacts-contract.mjs`, `server/enterprise/enterpriseSignedArtifactsContract.test.ts`, `scripts/verify/enterprise-database-completion-contract.mjs`, `docs/enterprise-deployment.md` | Execute the protected Cloudflare production workflow with real Cloudflare, managed PostgreSQL, SSO/JWKS, AI provider, signed artifact, runtime E2E, and mobile/store evidence. Keep DigitalOcean limited to managed PostgreSQL; do not reintroduce a production Node/Express API host. |
| P0-04 | Cloudflare | API Worker migration has started: `cloudflare/api-worker.ts` uses Hono, production `wrangler.api.jsonc` has Hyperdrive binding `HYPERDRIVE`, `npm run deploy:cloudflare-api:dry-run` proves the bundle/binding, `/api/enterprise/health` is the first read-only route, and `/api/enterprise/ai/budget`, `/api/enterprise/ai/model-configs`, `/api/enterprise/ai/provider-observability`, `/api/enterprise/ai/provider-credentials`, `/api/enterprise/ai/evaluation-regressions`, `/api/enterprise/ai/policy-decisions`, `POST /api/enterprise/ai/jobs`, `/api/enterprise/ai/jobs`, `/api/enterprise/ai/jobs/:id`, `/api/enterprise/ai/media-assets`, `/api/enterprise/ai/media-assets/:id/access`, `POST /api/enterprise/ai/media-assets/:id/quarantine`, `DELETE /api/enterprise/ai/media-assets/:id`, `POST /api/enterprise/ai/outbox-events/claim`, `POST /api/enterprise/ai/outbox-events/:id/dispatch-result`, `/api/enterprise/ai/outbox-events`, `/api/enterprise/audit-log`, `/api/enterprise/audit-log/integrity`, `/api/enterprise/analytics`, `/api/enterprise/resources/generated`, `/api/enterprise/reports/usage`, `/api/enterprise/ai/operations-evidence`, `/api/enterprise/ai-safety/evaluations`, `/api/enterprise/lms-sync-queue`, `/api/enterprise/incidents`, `POST /api/enterprise/incidents`, `/api/enterprise/launch-work-orders`, `/api/enterprise/review-tasks`, `/api/enterprise/service-health`, `/api/enterprise/continuity`, `/api/enterprise/support-sla`, `/api/enterprise/accessibility`, `/api/enterprise/legal-privacy`, `/api/enterprise/procurement-readiness`, and `POST /api/enterprise/workspace-mode` now have Worker PostgreSQL read/write paths that set tenant RLS context, validate the presented session proof against `enterprise_sessions.token_hash`, check route-specific permissions such as `analytics.read`, `audit.read`, `enterprise.read`, `approval.review`, `assignment.lms_sync`, `implementation.manage`, `resource.generate`, `security.manage`, or `workspace.manage`, and then read or mutate bounded tenant-scoped PostgreSQL rows. AI budget reads current-month `enterprise_ai_budget_ledger` usage plus approved `enterprise_ai_model_configs.cost_policy` budget limits; AI model configs read tenant/global `enterprise_ai_model_configs` rows with fail-closed provider/modality/status/policy/timestamp validation and query-filter validation; AI provider observability reads recent tenant-scoped `enterprise_ai_generation_jobs` rows plus tenant/global model config policies, validates provider/status/modality/timestamp/policy authority, and computes SLA/cost anomaly evidence before commit; AI provider credentials read `enterprise_ai_provider_credentials`, validate tenant/status/type/modalities/timestamps/disabled-state/rotation authority before commit, and return only safe DTOs with hashed `secretRef` previews while never selecting or serializing `secret_hash`, raw `secret_ref`, or unapproved metadata; AI evaluation regressions read `enterprise_ai_generation_jobs` rows with `metadata ? 'aiSafetyEvaluationId'`, validate status/risk/provider/flag payload authority before commit, build launch-blocking regression cases in the Worker, and require `security.manage`; AI policy decisions read `enterprise_policy_decisions` rows for `resource.generate`, validate effect/allowed/requires-approval, actor, entity, reasons, and rule-id authority before commit, and require `security.manage`; AI jobs list/detail reads use tenant-scoped `enterprise_ai_generation_jobs` rows, validate tenant/provider/model/status/modality/timestamp/cost/latency and secret-free input/output/metadata authority before commit, reject invalid list limits and invalid detail path ids before PostgreSQL, read details by `jobs.id::text = $2`, return safe `not_found` for missing detail rows, roll back on cross-tenant/malformed detail rows, and require `resource.generate`; AI job submission writes require `Idempotency-Key`, reject invalid or secret-shaped payloads before mutation, check approved model policy plus active provider credential availability, reserve monthly budget, insert the queued `enterprise_ai_generation_jobs` row, update credential last-used metadata, insert an `ai.generation.queued` outbox event, and complete the `enterprise_api_idempotency_keys` replay response in the same transaction so duplicate completed keys replay without a second job and SQL/model/budget/outbox failures roll back; AI outbox claim writes reject invalid claim JSON before PostgreSQL, require `security.manage`, use `FOR UPDATE SKIP LOCKED` to move due pending or stale processing AI outbox events to processing, increment attempts, clear `last_error`, stamp `last_attempted_at`, and roll back on SQL or malformed rows; AI outbox dispatch-result writes reject invalid path/body and secret-shaped error messages before PostgreSQL, require `security.manage`, update only tenant-owned processing AI outbox rows to sent, retrying pending, or terminal failed, move retry `available_at`, bound `last_error`, stamp terminal `processed_at`, return `ai_outbox_event_not_claimable` for non-claimable rows, and roll back on SQL or malformed rows; the AI outbox dispatch Queue consumer remains production-disabled, checks the expected queue name, validates messages before PostgreSQL through the separate `cloudflare/api-worker/aiOutboxQueue.ts` adapter module, acks poison messages, retries on config/SQL failure, and records provider-not-configured gaps as retrying tenant-scoped outbox transitions; remote Cloudflare Queue resource creation/deploy remains a separate approved infrastructure action beyond this code/config dry-run evidence; AI media asset reads use tenant-scoped `enterprise_media_assets` rows, validate tenant/storage provider/storage key/content type/checksum/status/deletion lifecycle/timestamps and secret-free metadata authority before commit, reject invalid limits before PostgreSQL, roll back on cross-tenant/malformed rows, and require `resource.generate`; AI media asset signed access reads one tenant-scoped `enterprise_media_assets` row by `assets.id::text = $2`, rejects invalid path ids and `expiresInSeconds` before PostgreSQL, requires `available` status, rolls back on missing/unavailable/cross-tenant/malformed rows, signs bounded R2/S3 access URLs with Worker Web Crypto, fails closed when storage signing config is absent, keeps storage secrets out of checked-in Wrangler vars, and requires `resource.generate`; AI media asset lifecycle writes reject invalid path/body and enabled tenant-data cache before PostgreSQL, require `security.manage`, read current asset state inside tenant RLS, prevent quarantining deleted assets, keep delete idempotent, update lifecycle metadata, and insert the matching `ai.media_asset.quarantined` or `ai.media_asset.deleted` outbox event in the same transaction before commit; AI outbox events read `enterprise_outbox_events`, validate status/attempt/timestamp/payload authority, reject invalid status filters before PostgreSQL, fail closed on secret-shaped payload keys, and require `security.manage`; audit-log reads `enterprise_audit_log`, validates tenant identity and hash seal fields before commit, rolls back on SQL, cross-tenant, or unsealed-row failure, and requires `audit.read`; audit-log integrity reads `enterprise_audit_log`, recomputes the tamper-evident hash chain in the Worker, reports invalid chains as `valid=false`, rolls back on SQL failure, and requires `audit.read`; analytics reads the latest `analytics_snapshot` singleton and verifies `payload_sha256` with `canonical-json-sha256-v1` before commit; generated resources read `enterprise_resources` rows filtered to `content->>'source' = 'runtime:generation'`, reject invalid limits before PostgreSQL, validate tenant/resource/timestamp authority before commit, roll back on SQL, cross-tenant, or malformed rows, and require `resource.generate`; usage reports combine that digest-verified analytics snapshot with `plan_usage_snapshot`, `plan_limit_event`, `policy_violation`, and period-bounded `enterprise_audit_log` activity, reject invalid periods before PostgreSQL, verify operational payload digests/tenant authority, roll back on SQL or digest failure, and require `analytics.read`; AI operations evidence verifies the same digest family before commit; AI safety evaluations read `enterprise_ai_generation_jobs` rows with `metadata ? 'aiSafetyEvaluationId'`, validate status/risk/provider/flag payload authority before commit, and summarize cleared/needs-review/blocked/high-risk counts; incident queue reads `enterprise_incident` operational records, validates tenant/status/severity/category/runbook/timeline payload authority before commit, and summarizes active/resolved/SLA/severity counts; incident creation writes require strict JSON/content validation, tenant-data Hyperdrive cache refusal, PostgreSQL session-token authority, `implementation.manage`, active owner resolution, canonical digest upserts for `admin_notification`, optional `launch_work_order`, and `enterprise_incident` operational records, sealed `incident.work_order.created` and `incident.created` audit evidence, rollback coverage, and snapshot-less incident/queue/work-order hydration; launch work-order queue reads `launch_work_order` operational records plus organization-unit and launch-policy rows, derives district/school visibility from PostgreSQL session authority, validates tenant/org/status/priority/category/SLA payload authority before commit, and summarizes open/in-progress/blocked/completed/SLA/assignment/escalation/urgent counts; review task queue reads `review_task` operational records, validates tenant/type/status/priority/assigned-role/timestamp/SLA payload authority before commit, and summarizes open/in-progress/overdue/completed/urgent review tasks; procurement readiness reads tenant settings, identity/session/access-review counts, bounded operational procurement records, launch scope/policy/work-order rows, and `enterprise_audit_log`, recomputes the audit hash chain, builds the readiness/trust evidence packet from PostgreSQL data, and requires `enterprise.read`; workspace-mode writes require strict JSON/content validation, reject unknown fields and tenant-data Hyperdrive caching, validate `enterprise_sessions` session-token authority, require `workspace.manage`, lock the current user row `FOR UPDATE`, update `enterprise_users.metadata.mode`, append sealed `workspace.mode.updated` audit evidence, and return snapshot-less `{ mode, previousMode, tenantId, userId }` hydration. These routes remain disabled in production config until protected live edge/session-authority evidence is captured. Protected production traffic promotion and live route evidence are still not complete. | `cloudflare/api-worker.ts`, `cloudflare/api-worker/aiOutboxQueue.ts`, `cloudflare/api-worker/aiOutboxQueue.test.ts`, `cloudflare/api-worker.test.ts`, `wrangler.api.jsonc`, `scripts/verify/cloudflare-api-worker-contract.mjs`, `docs/enterprise-cloudflare-production.md` | Add protected Worker upload/promote/deploy flow, capture actual Worker version IDs, wire API route/DNS, create the remote Cloudflare Queue/DLQ resources after explicit approval, run live edge/session-authority verification, enable tenant-scoped read routes in production through reviewed config, then move remaining read routes before writes/transactions. |
| P0-05 | Database release gate | Protected production deploy now has a `production-database-release-evidence` dependency that runs against secret-manager PostgreSQL URLs, but no live managed-DB production run has been captured yet. | `.github/workflows/enterprise-readiness.yml`, `scripts/verify/enterprise-production-readiness.mjs`, `scripts/verify/enterprise-database-promotion-evidence-contract.mjs`, `scripts/verify/enterprise-security-baseline-contract.mjs` | Execute the protected production workflow with real managed PostgreSQL credentials and retain the live `db:verify:live`, `verify:enterprise:postgres`, encrypted backup, restore drill, operations archive, AI operations archive, provider recovery evidence, promotion evidence, session authority, and credential isolation artifacts before closing this as live production evidence. |
| P0-06 | Migrations | Deprecated smoke-tenant cleanup migrations remain in the historical roster for checksum continuity, but production runner guard now removes them from destructive normal execution. Remaining closure is live managed-DB evidence showing zero candidates/no dirty migration record. | `server/db/migrate.ts`, `server/db/migrations/053_prune_outbox_smoke_tenants.sql`, `server/db/migrations/054_force_prune_outbox_smoke_tenants.sql`, `server/db/verifyEnterpriseDatabase.ts` | Keep `guardDeprecatedOutboxSmokeTenantPruneMigration` fail-closed: production records these migrations as no-op only when zero candidates exist; nonzero cleanup must use audited maintenance with tenant UUID allowlist, max row count, dry-run report, backup checkpoint, and change approval. |
| P0-07 | Frontend/mobile API config | Code-closed: production API origin now fails closed before app config import when empty, non-HTTPS, local/private, reserved `.example`/`.test`/`.invalid`, staging, preview, demo, sandbox, or dev origins are configured. EAS production/preview no longer carry `.example` API origins, and the mobile release gate rejects placeholder/non-production origins. | `e0a9d0c`, `eas.json`, `.env.production.example`, `src/config/appConfig.ts`, `src/config/appConfig.test.ts`, `src/features/enterprise/enterpriseMobileReleaseReadiness.ts`, `scripts/verify/mobile-release-contract.mjs` | Keep `verify:mobile-release`, app config behavior tests, and database-completion mobile release behavior green. Final live release still needs real DNS/edge/runtime evidence under P0-04 and P0-11, but local/mock fallback is fenced out of production config. |
| P0-08 | Frontend/mobile SSO | Code-closed: production/mobile app config now requires a real HTTPS `EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL`, EAS preview/production carry per-environment handoff URLs, and the callback screen completes backend `/api/enterprise/auth/sso-session` exchange before tenant account selection is persisted or workspace navigation is enabled. The E2E sweep now signs a real RS256 JWT and proves callback spoofed `session_id`/`actor_id` values are not reused as runtime authority. | `c4c3af9`, `eas.json`, `.env.production.example`, `src/config/appConfig.ts`, `src/screens/SsoCallbackScreen.tsx`, `src/features/enterprise/enterpriseSsoCallbackState.ts`, `src/features/enterprise/enterpriseApiAuth.ts`, `scripts/e2e/enterprise-session-tenant-operation-sweep.mjs`, `scripts/verify/mobile-release-contract.mjs` | Keep focused app/callback/runtime tests, `verify:mobile-release`, and `verify:enterprise-session-tenant-operation-ui` green. Final customer release still needs live IdP/provider evidence and protected runtime evidence under C1/H7/P0-11, but frontend/mobile no longer persists SSO tenant state before server session authority. |
| P0-09 | AI credentials | Code-closed for governed PostgreSQL AI paths: tenant/provider runtime credentials are resolved at the call site through `resolveEnterpriseAiProviderRuntimeCredential`, checked against approved model config and active provider credential state, passed into Gemini/OpenAI/fal adapters as runtime-only request credentials, and audited as safe credential id/type/ref-preview metadata without serializing raw secrets. Tenant-specific env refs are provider allow-listed and missing/revoked/unresolvable credentials fail closed before synchronous generation queueing or before async provider submission. | `6663ec1`, `server/ai/aiJobRepository.ts`, `server/ai/aiJobPipeline.ts`, `server/ai/callModel.ts`, `server/ai/providers/openaiProvider.ts`, `server/ai/providers/googleProvider.ts`, `server/ai/providers/falProvider.ts`, `scripts/verify/enterprise-provider-credential-rotation-contract.mjs` | Keep provider credential rotation/runtime verifier, focused AI credential tests, typecheck, lint, and database completion green. Final live release still needs protected secret-manager env evidence and the separate P0-10 cutover so production generation cannot bypass the governed PostgreSQL AI job path. |
| P0-10 | AI runtime path | Code-closed for the synchronous resource generation API: `/api/generate-resource` now calls `assertProductionGovernedAiRuntime()` before enterprise snapshot lookup, authorization, preflight, demo generation, direct model calls, or AI safety writes. If any production signal is present and PostgreSQL enterprise state is not the active authority, the route returns a controlled 503 and never enters the file/demo/direct generation path. | `709832e`, `server/api/resourceGenerationRoutes.ts`, `server/api/resourceGenerationRoutes.test.ts`, `scripts/verify/enterprise-database-completion-contract.mjs` | Keep the focused route guard test, typecheck/lint/diff-check, and database completion green. Final production release still needs live protected runtime evidence under P0-11, and async worker hardening remains tracked separately under P1-03. |
| P0-11 | Release evidence | Code-closed for release semantics: `verify:enterprise:production-release` now runs `enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release`, and protected release `ok` is false unless live PostgreSQL prerequisites, database promotion evidence, dependency audit, signed artifact evidence, current-env production config, SSO/session/DB-credential/live-response evidence, Cloudflare live edge, runtime E2E, and mobile store evidence all pass with no skipped promotion-critical checks. | `d5efe0f`, `package.json`, `scripts/verify/enterprise-production-readiness.mjs`, `server/db/enterpriseProductionReadinessReport.test.ts`, `scripts/verify/enterprise-database-completion-contract.mjs` | Keep the protected release gate tests, typecheck/lint, security baseline, continuity ledger, and database completion green. Final customer launch still requires executing this protected gate with real managed PostgreSQL, IdP/JWKS, Cloudflare, signed artifact, runtime E2E, and mobile store evidence under P0-03/P0-04/P0-05. |

## P1 High Priority Gaps

These are not optional polish. They are required for an enterprise-grade launch
after P0 closes.

| ID | Domain | Gap | Required Closure |
| --- | --- | --- | --- |
| P1-01 | Backend lifecycle | Code-closed for the legacy/local API shutdown semantics: the Node entrypoint registers `SIGTERM`/`SIGINT`, marks readiness draining before shutdown, keeps `/health` live while `/ready` fails closed, closes the HTTP server, drains `closePostgresPool`, forces deterministic failure exit on timeout, ignores duplicate shutdown signals, and prevents a late close callback from downgrading a forced failure. | Keep `verify:enterprise-api-lifecycle`, focused lifecycle tests, security baseline, and database completion green while the legacy harness exists. Production lifecycle evidence must come from Cloudflare Worker deploy/rollback plus managed PostgreSQL runtime evidence, not a DigitalOcean Node origin. |
| P1-02 | AI resilience | Code-closed for direct model/provider resilience: direct Gemini/OpenAI resource generation now uses the shared abortable provider resilience wrapper, safe operations retry under `AI_PROVIDER_RETRY_MAX_ATTEMPTS`/`AI_PROVIDER_RETRY_BACKOFF_MS`, queue-style non-idempotent submit operations do not retry, and provider operation concurrency is isolated by `AI_PROVIDER_BULKHEAD_MAX_CONCURRENT` before circuit-breaker accounting. | Keep `verify:enterprise-ai-provider-resilience`, focused provider/callModel tests, production-config checks, typecheck/lint/audit, and database-completion green. Remaining live closure is observing provider timeout/retry/circuit/bulkhead metrics against real Gemini/OpenAI/fal credentials during production runtime E2E evidence. |
| P1-03 | AI workers | Code-closed for durable AI worker behavior: `start:ai-worker` runs `dist/server/ai/enterpriseAiWorker.js`, and `verify:enterprise-ai-worker` behavior-tests provider polling/outbox dispatch. Production deployment ownership is moving to Cloudflare Queue/Worker evidence instead of a DigitalOcean Node component. | Keep `verify:enterprise-ai-worker`, `verify:enterprise-production-config`, Cloudflare API Worker, security baseline, and database-completion gates green. Remaining live closure is provisioning the Cloudflare async resources after explicit infrastructure approval, running with real provider/database/outbox secrets, then adding observed worker readiness/stuck-job recovery evidence to P1-16/P1-19 before customer launch. |
| P1-04 | Rate limiting | Code-closed for origin-side distributed quotas: production runtime now requires `RATE_LIMIT_STORE=postgres`, the legacy middleware derives tenant+actor+route quota keys only from verified signed enterprise session proofs, anonymous traffic falls back to network+route hashes without trusting spoofable identity or forwarded-for headers, and `enterprise_rate_limit_counters` stores atomic PostgreSQL `ON CONFLICT` counters with bounded request-id audit correlation and fail-closed `rate_limit_unavailable` behavior when the shared quota authority is down. | Keep `verify:enterprise-distributed-rate-limit`, focused middleware/runtime tests, production-config, Cloudflare API Worker, security baseline, and database completion green. Remaining live closure is executing the protected production workflow with managed PostgreSQL and Cloudflare WAF/live-edge evidence so both edge and Worker quota observations are captured from real traffic. |
| P1-05 | Webhooks | Code-closed for AI outbox webhook signing: outbox HTTP delivery now fails closed before `fetch` unless `ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET` is configured, the manual dispatch route asserts signing readiness before claiming outbox rows, the AI worker fails closed instead of silently skipping a destination with missing signing material, and `verify:enterprise-outbox-webhook-signing` is now wired into production readiness and database completion. | Keep `verify:enterprise-outbox-webhook-signing`, focused delivery/route/worker tests, integration allowlist, security baseline, continuity ledger, and database completion green. Remaining live closure is executing protected production runtime evidence with real secret-manager webhook signing, rotation review, outbox retry observations, and downstream receiver verification under P1-19. |
| P1-06 | AI cost | Code-closed for runtime queue governance: approved model generation now fails closed unless cost policy defines a positive `estimatedCostCents` or `costCentsPerRun` and a positive `monthlyBudgetCents` or `tenantMonthlyBudgetCents`; zero-cost and unlimited approved models can no longer create queued jobs or budget reservations. | Keep `verify:enterprise-ai-provider-observability`, focused repository cost-policy tests, security baseline, continuity ledger, and database completion green. Remaining live closure is executing protected runtime E2E with finance-approved Gemini/OpenAI/fal model pricing, provider actual-cost observations, tenant budget alerts, and spend-audit review evidence. |
| P1-07 | Database least privilege | Code-closed for runtime role grants: production role bootstrap plus migrations `106_runtime_role_least_privilege_grants.sql`, `107_runtime_session_import_update_grant.sql`, and `108_runtime_policy_decision_import_update_grant.sql` revoke wildcard current-table DML, sequence, function, and future default privileges from `digentra_app`, then re-grant only the explicit per-table runtime privilege matrix required by live import/read-model workflows. The live grant-drift evaluator now detects table-specific unexpected privileges and runtime default table DML grants. | Keep `db:verify`, live grant drift, role-drill, security baseline, continuity ledger, and database completion green. Remaining live closure is applying the grant reconciliation against the managed production database and retaining the `live-production-grant-drift` evidence packet with zero runtime default privileges. |
| P1-08 | Restore role | Code-closed for restore-role privilege separation: `digentra_restore` is now `NOCREATEDB`, product database `CONNECT` grants exclude it, restore drills require a separate `DATABASE_RESTORE_ADMIN_URL` for disposable create/drop, and credential-isolation evidence rejects restore-admin reuse of managed roles. | Keep restore safety tests, production grant drift, production config, credential-isolation evidence, security baseline, continuity ledger, and database completion green. Remaining live closure is provisioning `PRODUCTION_DATABASE_RESTORE_ADMIN_URL` in the managed DB secret manager, rotating the existing restore role to `NOCREATEDB`, and retaining a live encrypted restore drill evidence packet. |
| P1-09 | PITR/WAL | Code-closed for provider-backed recovery evidence: production release jobs must materialize `digentra-database-provider-recovery-evidence-v1`, then `verify:enterprise-database-provider-recovery-evidence` and `verify:enterprise-database-promotion-evidence` both validate provider PITR/WAL status, retention, latest restorable time, RPO/RTO, digest-pinned source artifacts, freshness, provenance, and secret-free metadata before database promotion can be approved. | Execute the protected production workflow with a fresh DigitalOcean managed PostgreSQL provider evidence artifact under `work/enterprise-database-provider-recovery-evidence.json`, retain the verifier report and source artifact digests, and keep `verify:enterprise-database-provider-recovery-evidence`, `verify:enterprise-database-promotion-evidence`, security baseline, and database completion green. |
| P1-10 | Restore correctness | Code-closed for restore correctness evidence: encrypted restore drills now fail closed unless the restored database proves migration checksum parity against the immutable migration catalog, tenant sample integrity with hashed tenant identifiers, application smoke under restored tenant context, and measured RTO within `DATABASE_PITR_RTO_MINUTES`. The database operations archive and promotion evidence gate both reject broad-shape-only restore reports. | Keep `server/db/logicalRestoreDrillSafety.test.ts`, `server/db/databaseOperationsEvidenceArchive.test.ts`, `server/db/databasePromotionEvidence.test.ts`, `verify:enterprise-database-completion`, typecheck, lint, security baseline, and continuity ledger green. Remaining live closure is executing the protected production workflow against the managed PostgreSQL cluster and retaining a fresh encrypted restore drill report carrying `migrationChecksumParity`, `tenantSampleIntegrity`, `appSmoke`, and `restoreTiming` evidence. |
| P1-11 | Production parity | CI live PostgreSQL uses local SSL-disabled service. | Keep CI service for regression, but production promotion must use real managed-DB evidence with SSL and role isolation. |
| P1-12 | Frontend auth gating | UI route rendering is not a real auth boundary and can render stale/mock state before verified hydration. | Add route/screen gating so enterprise UI waits for verified session authority or renders an auth-required/unavailable state. |
| P1-13 | Mobile identity | Preview and production mobile identities share scheme/bundle/package/keychain service. | Split preview/prod app identity, scheme, and keychain service to avoid deep-link/session collisions. |
| P1-14 | Offline privacy | Code-closed for generated resource history: production enterprise builds now treat generated resources as sensitive classroom content, purge the legacy AsyncStorage history key, never call plaintext `setItem`, keep only in-memory current-session history after save, and rely on the PostgreSQL-backed enterprise API for authoritative history until an encrypted, tenant-bound, expiring offline cache is approved. | Keep `verify:mobile-release`, `src/storage/resourceHistoryStorage.test.ts`, app config tests, typecheck, lint, and mobile release evidence green. Final live/store closure still requires production mobile store evidence proving no sensitive offline storage entitlement or release exception is approved. |
| P1-15 | Observability | Code-closed for release gating: `verify:enterprise-observability-evidence` and `verify:enterprise-observability-evidence:env` now require reviewed `digentra-enterprise-observability-evidence-v1` proof for OTEL/Prometheus/vendor export, dashboards, alert rules, SLO gates, and on-call runbooks with digest-checked artifacts and secret-free bounded metadata. | Keep the static verifier, focused behavior tests, production config, security baseline, continuity ledger, and database completion green. Remaining live closure is executing the current-env gate with the real production observability provider workspace, dashboards, routed alert rules, and on-call runbook review evidence before customer launch. |
| P1-16 | Metrics exposure | Code-closed for API-local exposure: production `/metrics` now requires `ENTERPRISE_METRICS_ACCESS_TOKEN` before database readiness work, `/ready` includes auth/session, SSO/JWKS, AI provider defaults/secrets, outbox URL/secret/allowlist, AI worker tenant/polling, metrics access, enterprise state, and database checks, and observability verification pins route/helper/tests/docs. | Keep `verify:enterprise-observability-privacy`, focused metrics/readiness tests, production config, Cloudflare API Worker, security baseline, and database completion green. Remaining live closure is executing production observability evidence and runtime E2E current-env gates with real production providers and runtime traffic under P1-15/P1-19. |
| P1-17 | API validation | Code-closed for legacy Node AI query broadening: Express AI list/filter routes now parse bounded strict query schemas before snapshot/auth/repository access for policy decisions, model configs, jobs, media assets, and outbox events. Invalid numeric limits, unsupported provider/modality/status enum values, and polluted values return `400` instead of silently defaulting to broad result sets. | Keep `server/api/enterpriseAiRoutes.test.ts`, database-completion API-boundary behavior tests, Cloudflare Worker query validation tests, typecheck, lint, and security baseline green. Remaining live closure is covered by protected runtime E2E evidence proving production traffic uses the same fail-closed API behavior at the edge/origin. |
| P1-18 | Signed artifacts | Code-closed for protected workflow fetch semantics: the Cloudflare production job now downloads the `enterprise-signed-artifact-reports` bundle into `work/` before running `verify:enterprise-signed-artifacts`, and the signed-artifact workflow contract fails if that download step is missing, late, or not pinned to `actions/download-artifact@v4`. Non-production local runs may still skip manifest validation, but protected release profiles require the manifest path and fail closed when it is absent, stale, unsigned, missing required artifact kinds, or missing Cloudflare API Worker security evidence. | Final live closure is executing the protected workflow with a real generated or fetched signed manifest for Cloudflare API Worker, web, edge Worker, iOS, Android, and migration artifacts plus GitHub/Sigstore attestation verifier outputs. |
| P1-19 | Runtime E2E | Code-closed for observed runtime-flow evidence: `verify:enterprise-runtime-e2e-evidence:env` now requires `observedFlows` for API readiness, SSO session exchange, signed-session route auth, tenant switching, AI generation policy jobs, AI provider failover, PostgreSQL mutation writes, PostgreSQL read-model refresh, outbox/webhook dispatch, and mobile SSO handoff with positive bounded counts and digest-checked artifacts. | Keep the static verifier, focused behavior tests, production config, security baseline, continuity ledger, and database completion green. Remaining live closure is executing the current-env gate against the real production web, iOS, Android, API, SSO, AI, and managed PostgreSQL runtime before customer launch. |
| P1-20 | Rollback | Code-closed for protected rollback evidence: Cloudflare production deployment evidence now requires the `production-database-release-evidence` artifact to be downloaded before manifest build, binds previous and candidate Worker version ids to the production route, verifies the deployment-status JSON digest, requires the exact Worker rollback command, pre-promotion and post-rollback smoke commands, a protected rollback rehearsal cadence, and a forward-only/backward-compatible database migration posture tied to database promotion and operations evidence. | Keep `verify:cloudflare-protected-deployment`, focused protected deployment tests, production readiness, security baseline, continuity ledger, and database completion green. Remaining live closure is executing the protected production workflow with real Cloudflare Worker deployment status, managed PostgreSQL backup/restore/promotion evidence, live edge evidence, runtime E2E evidence, and a retained rollback drill packet. |

## P2 Enterprise Hardening

These should be scheduled after the P0/P1 foundations are in place.

- Separate static contract reports from executable behavior evidence in naming,
  summaries, and promotion semantics.
- Replace source-token tests with exported analyzer tests, child-process failure
  tests, live fixtures, or behavioral integration tests.
- Expand negative route tests across roster, templates, learning ops, launch,
  reports, billing, assignments, identity, AI, and admin routes.
- Add web/mobile accessibility, privacy, session-expiry, offline, and error
  boundary E2E coverage.
- Mark `docker-compose.yml` as dev-only and bind Postgres locally if retained.
- Add KMS-backed backup key custody, key rotation evidence, and recovery
  ownership records.
- Add formal production runbooks for deploy, rollback, restore, incident,
  secret rotation, AI provider outage, and tenant isolation response.

## Implementation Order

This is the execution order. Do not start later phases until the earlier phase
has tests and evidence.

1. Production runtime classifier and fail-closed env/secret schema.
2. Local `.env` loading for developer commands plus production secret-manager
   injection contract.
3. Production Cloudflare API Worker deploy path: Worker contract, Hyperdrive
   config, signed-artifact binding, dry-run evidence, protected version
   promotion, rollback proof, and live edge/runtime evidence.
4. Protected release gate consolidation: `verify:enterprise:production-release`
   now treats skipped/static/file-backed promotion-critical evidence as a
   blocked release. The remaining work is executing that protected gate against
   real managed DB, IdP, Cloudflare, runtime E2E, signed artifact, and
   mobile/store evidence.
5. Database safety: protected deploy DB evidence, destructive migration
   production guard live evidence, least-privilege grants, restore/PITR
   evidence.
6. AI production path: tenant credential resolution at call site, Gemini text
   path, OpenAI image path, Fal media path, governed pipeline, timeouts, worker,
   budget, outbox signing.
7. Frontend/mobile production config: reject placeholder origins, remove prod
   mock fallback, wire SSO handoff/session exchange, route auth gating, split
   preview/prod identity.
8. Evidence quality: convert source-token contracts into executable behavior
   gates and rename static checks so they cannot be mistaken for live proof.
9. Observability and operations: metrics protection, telemetry export, alerts,
   SLOs, runbooks, rollback, restore drills.
10. Full clean CI release rehearsal against real managed PostgreSQL, real IdP,
    real provider credentials, real Cloudflare edge, and real mobile/web
    release evidence.

## Current Cloudflare Delta

- 2026-06-28: Current slice moved
  `POST /api/enterprise/implementation/activate` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires
  `implementation.manage`, accepts only a bounded optional
  `acknowledgeWarnings` body before PostgreSQL, locks the tenant row with
  `FOR UPDATE`, reads launch readiness, launch policy, work orders, audit
  integrity, risk, and AI safety evidence from PostgreSQL authority, commits
  sealed blocked/warning gate audits before returning 409, persists tenant
  status as `active` only after readiness, warning acknowledgement, and critical
  risk remediation gates pass, appends sealed `tenant.launch.activated` audit
  evidence in the same transaction, rolls back on persistence failure, and
  hydrates success from the PostgreSQL snapshot read model. The local contract
  now reports 141 canonical routes, 122 Worker declarations, 125 effective
  Worker routes, 118 Express-equivalent routes moved, 50 moved POST routes, and
  23 missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `5c199bf` moved
  `POST /api/enterprise/district-launch-console/actions` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires
  `implementation.manage`, validates only bounded `action`, `organizationUnitId`,
  and `note` request bodies before PostgreSQL, locks the target organization
  unit, rejects archived or out-of-scope units, reads organization-unit scope
  from PostgreSQL authority, persists activate/pause status changes, writes
  digest-sealed `launch_work_order` plus optional `admin_notification`
  operational records, appends sealed action and work-order audit evidence in
  one transaction, rolls back on operational or audit persistence failure, and
  hydrates the success response from PostgreSQL snapshot and district launch
  console read models. The local contract now reports 141 canonical routes, 120
  Worker declarations, 123 effective Worker routes, 116 Express-equivalent
  routes moved, 48 moved POST routes, and 25 missing write routes. Remaining
  closure is unchanged: no production flag enablement, external Worker deploy,
  live Hyperdrive probe, or protected live edge/session authority evidence has
  been captured for this route yet.

- 2026-06-28: Commit `c19213a` moved
  `POST /api/enterprise/compliance/violations/work-orders` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires
  `security.manage`, validates only bounded `violationIds` and `note` request
  bodies before PostgreSQL, locks matching tenant `policy_violation`
  operational rows, reads launch policy and organization-unit authority from
  PostgreSQL, skips violations with active work orders, writes digest-sealed
  `launch_work_order` and `admin_notification` operational records, appends
  sealed batch and per-work-order audit evidence in one transaction, and rolls
  back on operational or audit persistence failure. The local contract now
  reports 141 canonical routes, 119 Worker declarations, 122 effective Worker
  routes, 115 Express-equivalent routes moved, 47 moved POST routes, and 26
  missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `e2743b2` moved
  `POST /api/enterprise/security/sso-claims/evaluate` into the Cloudflare/Hono
  API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `security.manage`,
  validates only bounded `email` and `claims` request bodies before PostgreSQL,
  rejects raw top-level token material, locks tenant settings and
  digest-verified SSO claim mappings, evaluates allowed domains and enabled
  mapping authority from PostgreSQL, returns no raw or normalized claim values,
  appends sealed `sso.claims.evaluated` audit evidence in the same transaction,
  and rolls back on mapping, authorization, or audit persistence failure. The
  local contract now reports 141 canonical routes, 116 Worker declarations, 119
  effective Worker routes, 112 Express-equivalent routes moved, 44 moved POST
  routes, and 29 missing write routes. Remaining closure is unchanged: no
  production flag enablement, external Worker deploy, live Hyperdrive probe, or
  protected live edge/session authority evidence has been captured for this
  route yet.

- 2026-06-28: Commit `dbe1aaf` moved
  `POST /api/enterprise/risk-register/remediation-plan` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `implementation.manage`,
  validates bounded risk ids, booleans, and notes before PostgreSQL, locks the
  tenant profile and active admin notification evidence, verifies operational
  record digests, builds the remediation plan from PostgreSQL read models,
  deduplicates existing notifications, creates deterministic SHA-256 admin
  notification ids, appends sealed `risk.remediation_plan.created` audit
  evidence in the same transaction, returns a narrow snapshot-less Worker
  mutation result, and refreshes frontend/mobile state through the canonical
  PostgreSQL snapshot read-model. The local contract now reports 141 canonical
  routes, 115 Worker declarations, 118 effective Worker routes, 111
  Express-equivalent routes moved, 43 moved POST routes, and 30 missing write
  routes. Remaining closure is unchanged: no production flag enablement,
  external Worker deploy, live Hyperdrive probe, or protected live edge/session
  authority evidence has been captured for this route yet.

- 2026-06-28: Commit `790dae1` moved
  `POST /api/enterprise/customer-success/health-review` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `implementation.manage`,
  validates the empty action body before PostgreSQL, locks the digest-verified
  singleton `tenant_health` operational record with `FOR UPDATE`, rejects
  malformed tenant-health lifecycle and signal payloads, writes reviewed
  actor/time evidence, creates customer-success admin notification evidence for
  `critical`/`at_risk` health, appends sealed `tenant.health.reviewed` audit
  evidence in the same transaction, returns a narrow snapshot-less Worker
  mutation result, and refreshes frontend/mobile state through the canonical
  PostgreSQL snapshot read-model. The local contract now reports 141 canonical
  routes, 110 moved routes, 42 moved POST routes, and 31 missing write routes.
  Remaining closure is unchanged: no production flag enablement, external
  Worker deploy, live Hyperdrive probe, or protected live edge/session authority
  evidence has been captured for this route yet.

- 2026-06-28: Commit `c64e29f` moved
  `POST /api/enterprise/compliance/violations/:id/acknowledge` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires
  `security.manage`, rejects unexpected body payloads before PostgreSQL,
  validates safe path ids, locks the digest-verified tenant policy-violation
  operational record with `FOR UPDATE`, writes acknowledged actor/time evidence,
  appends sealed `policy.violation.acknowledged` audit evidence in the same
  transaction, returns a narrow snapshot-less Worker mutation result, and
  refreshes frontend/mobile state through the canonical PostgreSQL snapshot
  read-model for both acknowledgement and status Worker results. The local
  contract now reports 141 canonical routes, 109 moved routes, 41 moved POST
  routes, and 32 missing write routes. Remaining closure is unchanged: no
  production flag enablement, external Worker deploy, live Hyperdrive probe, or
  protected live edge/session authority evidence has been captured for this
  route yet.

- 2026-06-28: Commit `ae0128b` moved
  `POST /api/enterprise/reports/exports` into the Cloudflare/Hono API Worker
  PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_REPORT_EXPORT_CREATE_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `reports.export`, validates
  bounded report type/format/period bodies plus secret-shaped fields before
  PostgreSQL, rejects one-sided, reversed, malformed, or future report periods,
  computes usage/evidence metrics from live PostgreSQL read models, writes the
  digest-sealed `report_export` operational record, appends sealed
  `report.export.completed` and `report.export.requested` audit evidence in the
  same transaction, returns a narrow snapshot-less Worker mutation result, and
  refreshes frontend/mobile state through the canonical PostgreSQL snapshot
  read-model when the Worker result shape is used. The local contract now
  reports 141 canonical routes, 108 moved routes, 40 moved POST routes, and 33
  missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `0d4f94f` moved
  `POST /api/enterprise/data-governance/retention-runs` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_DATA_RETENTION_RUN_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `data.manage`, validates
  bounded retention mode bodies before PostgreSQL, locks tenant security policy
  settings with `FOR UPDATE`, computes cutoff summaries from live PostgreSQL
  tenant data, preserves append-only audit log and policy-decision rows while
  reporting them as summary evidence, cleans supported expired sessions,
  expired invitations, and policy-violation operational records when `apply`
  is requested without legal hold, writes the digest-sealed
  `data_retention_run` operational record, appends sealed
  `data.retention.run` audit evidence in the same transaction, and returns the
  narrow snapshot-less retention mutation result. The local contract now
  reports 141 canonical routes, 107 moved routes, 39 moved POST routes, and 34
  missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `ad09ae4` moved
  `POST /api/enterprise/data-governance/exports` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_DATA_EXPORT_CREATE_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `data.manage`, validates
  bounded export bodies and secret-shaped field names before PostgreSQL, locks
  student or organization-unit scope references when provided, computes export
  record counts from live PostgreSQL tenant data, writes the digest-sealed
  `data_export` operational record, appends sealed `data.export.completed` and
  `data.export.requested` audit evidence in the same transaction, and returns
  the narrow snapshot-less data export mutation result for frontend/mobile
  hydration. The local contract now reports 141 canonical routes, 106 moved
  routes, and 35 missing write routes. Remaining closure is unchanged: no
  production flag enablement, external Worker deploy, live Hyperdrive probe, or
  protected live edge/session authority evidence has been captured for this
  route yet.

- 2026-06-28: Commit `5f2cfd6` moved
  `POST /api/enterprise/data-governance/subject-requests` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires `data.manage`,
  validates bounded subject-request bodies before PostgreSQL, locks the target
  student user row with `FOR UPDATE`, requires active student authority and a
  persisted student role, writes the digest-sealed `data_subject_request`
  operational record, appends sealed `data.subject_request.created` audit
  evidence in the same transaction, and returns the narrow snapshot-less data
  subject request mutation result for frontend/mobile hydration. The local
  contract now reports 141 canonical routes, 105 moved routes, and 36 missing
  write routes. Remaining closure is unchanged: no production flag enablement,
  external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `e7a4c79` moved
  `POST /api/enterprise/lms-sync-runs/:id/retry` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `assignment.lms_sync`,
  locks and digest-verifies the `lms_sync_run` operational record before
  trusting retry state, rejects already-synced or retry-exhausted runs before
  assignment mutation, locks assignment/classroom authority, enforces teacher
  classroom scope, checks connected LMS integration authority, updates
  assignment LMS metadata plus delivery readiness, upserts the retried
  `lms_sync_run` operational record, appends sealed
  `assignment.lms_sync.retry` and `assignment.lms_synced` audit evidence in the
  same transaction, and returns the narrow snapshot-less LMS mutation result for
  frontend/mobile hydration. The local contract now reports 141 canonical
  routes, 104 moved routes, and 37 missing write routes. Remaining closure is
  unchanged: no production flag enablement, external Worker deploy, live
  Hyperdrive probe, or protected live edge/session authority evidence has been
  captured for this route yet.

- 2026-06-28: Commit `5c50d50` moved
  `POST /api/enterprise/incidents` into the Cloudflare/Hono API Worker
  PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `implementation.manage`,
  validates bounded incident create bodies before PostgreSQL, resolves active
  owners when supplied, writes `admin_notification`, optional
  `launch_work_order`, and `enterprise_incident` operational records through the
  canonical payload digest upsert path, appends sealed
  `incident.work_order.created` and `incident.created` audit evidence in the
  same transaction, and returns a narrow snapshot-less incident/queue/work-order
  response for frontend/mobile hydration. The local contract now reports 141
  canonical routes, 103 moved routes, and 38 missing write routes. Remaining
  closure is unchanged: no production flag enablement, external Worker deploy,
  live Hyperdrive probe, or protected live edge/session authority evidence has
  been captured for this route yet.

- 2026-06-28: Commit `add51e7` moved
  `POST /api/enterprise/workspace-mode` into the Cloudflare/Hono API Worker
  PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL=false` in production config, refuses
  tenant-data Hyperdrive query caching, validates session authority against
  PostgreSQL `enterprise_sessions`, requires `workspace.manage`, locks the
  current user row with `FOR UPDATE`, updates only that user's
  `enterprise_users.metadata.mode` authority, appends sealed
  `workspace.mode.updated` audit evidence in the same transaction, and returns a
  narrow snapshot-less workspace mode response for frontend/mobile hydration. The
  local contract now reports 141 canonical routes, 102 moved routes, and 39
  missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `b4010bb` moved
  `POST /api/enterprise/assignments` into the Cloudflare/Hono API Worker
  PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `assignment.create`, locks
  classroom authority with `FOR UPDATE`, enforces tenant-wide staff or
  classroom-teacher scope, digest-verifies the optional approval request,
  inserts the `assignment.create` policy decision, upserts the generated resource
  into `enterprise_resources`, inserts the assignment into
  `enterprise_assignments`, appends sealed `assignment.created` audit evidence in
  the same transaction, and returns a narrow snapshot-less creation response for
  frontend/mobile hydration. The local contract now reports 141 canonical
  routes, 101 moved routes, and 40 missing write routes. Remaining closure is
  unchanged: no production flag enablement, external Worker deploy, live
  Hyperdrive probe, or protected live edge/session authority evidence has been
  captured for this route yet.

- 2026-06-28: Commit `919dbd5` moved
  `POST /api/enterprise/submissions/:id/review` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL=false` in production
  config, refuses tenant-data Hyperdrive query caching, validates session
  authority against PostgreSQL `enterprise_sessions`, requires
  `assignment.review`, locks the submission and assignment authority with
  `FOR UPDATE`, enforces tenant-wide reviewer or classroom-teacher scope,
  validates rubric criterion ids and max-score bounds from PostgreSQL
  assignment settings, persists reviewed/returned feedback into
  `enterprise_student_submissions`, refreshes assignment submission summary
  fields in `enterprise_assignments.settings`, appends sealed
  `assignment.submission.reviewed` audit evidence in the same transaction, and
  returns a narrow snapshot-less review response for frontend/mobile hydration.
  The local contract now reports 141 canonical routes, 100 moved routes, and
  41 missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `bb8f201` moved
  `POST /api/enterprise/assignments/:id/submissions` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `student.access`, locks
  assignment and student authority with `FOR UPDATE`, enforces student
  self-access or tenant/classroom scope, rejects closed or non-visible
  assignments before mutation, inserts the `assignment.submit` policy decision,
  upserts `enterprise_student_submissions`, refreshes assignment submission
  summary fields in `enterprise_assignments.settings`, appends sealed
  `assignment.submission.created` audit evidence in the same transaction, and
  returns a narrow snapshot-less submission response for frontend/mobile
  hydration. The local contract now reports 141 canonical routes, 99 moved
  routes, and 42 missing write routes. Remaining closure is unchanged: no
  production flag enablement, external Worker deploy, live Hyperdrive probe, or
  protected live edge/session authority evidence has been captured for this
  route yet.

- 2026-06-28: Commit `6d430be` moved
  `POST /api/enterprise/assignments/:id/lms-sync` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `assignment.lms_sync`,
  locks assignment authority with `FOR UPDATE`, enforces teacher classroom
  scope, resolves the requested connected LMS integration and tenant policy
  from PostgreSQL, updates assignment LMS metadata and delivery readiness in
  `enterprise_assignments.settings`, writes an `lms_sync_run` operational
  record, appends sealed `assignment.lms_synced` audit evidence in the same
  transaction, and returns a narrow snapshot-less LMS sync response for
  frontend/mobile hydration. The local contract now reports 141 canonical
  routes, 98 moved routes, and 43 missing write routes. Remaining closure is
  unchanged: no production flag enablement, external Worker deploy, live
  Hyperdrive probe, or protected live edge/session authority evidence has been
  captured for this route yet.

- 2026-06-28: Commit `7a2ef5e` moved
  `POST /api/enterprise/assignments/:id/delivery` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `assignment.create`, locks
  assignment authority with `FOR UPDATE`, enforces teacher classroom scope,
  resolves classroom/LMS/tenant policy authority from PostgreSQL, records
  `assignment.deliver` policy decisions for publish attempts, updates
  `enterprise_assignments.status`, `delivery_status`, and settings in one
  transaction, appends sealed `assignment.delivery.updated` or
  `assignment.reminder.sent` audit evidence, and returns a narrow snapshot-less
  delivery response for frontend/mobile hydration. The local contract now
  reports 141 canonical routes, 97 moved routes, and 44 missing write routes.
  Remaining closure is unchanged: no production flag enablement, external
  Worker deploy, live Hyperdrive probe, or protected live edge/session
  authority evidence has been captured for this route yet.

- 2026-06-28: Commit `183ac23` moved
  `PUT /api/enterprise/assignments/:id/rubric` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `assignment.review`, locks
  assignment authority with `FOR UPDATE`, enforces teacher classroom scope,
  verifies referenced curriculum standards from PostgreSQL authority, persists
  rubric and assignment standard ids into `enterprise_assignments.settings`,
  preserves the legacy assignment projection, appends sealed
  `assignment.rubric.updated` audit evidence in the same transaction, and
  returns a narrow snapshot-less rubric response for frontend/mobile hydration.
  The local contract now reports 141 canonical routes, 96 moved routes, and 45
  missing write routes. Remaining closure is unchanged: no production flag
  enablement, external Worker deploy, live Hyperdrive probe, or protected live
  edge/session authority evidence has been captured for this route yet.

- 2026-06-28: Commit `eaf164b` moved
  `POST /api/enterprise/curriculum/standards` into the Cloudflare/Hono API
  Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `curriculum.manage`, locks
  duplicate normalized-code candidates, writes the digest-sealed
  `curriculum_standard` operational record, appends sealed
  `curriculum.standard.created` audit evidence, and returns a narrow
  snapshot-less standard response for frontend/mobile hydration. The local
  contract now reports 141 canonical routes, 95 moved routes, and 46 missing
  write routes. Remaining closure is unchanged: no production flag enablement,
  external Worker deploy, live Hyperdrive probe, or protected live edge/session
  authority evidence has been captured for this route yet.

- 2026-06-28: Commit `3e655f0` moved `POST /api/enterprise/classrooms` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL=false` in production config,
  refuses tenant-data Hyperdrive query caching, validates session authority
  against PostgreSQL `enterprise_sessions`, requires `roster.manage`, locks
  teacher staff authority, resolves organization-unit authority, writes
  `enterprise_classrooms`, appends sealed `classroom.created` audit evidence,
  and returns a narrow snapshot-less classroom response for frontend/mobile
  hydration. Remaining closure is unchanged: no production flag enablement,
  external Worker deploy, live Hyperdrive probe, or protected live edge/session
  authority evidence has been captured for this route yet.

- 2026-06-28: Commit `43182b7` moved `POST /api/enterprise/students` into the
  Cloudflare/Hono API Worker PostgreSQL write path. The route is protected by
  `ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL=false` in production config, refuses
  tenant-data Hyperdrive query caching, validates session authority against
  PostgreSQL `enterprise_sessions`, requires `roster.manage`, locks classroom
  authority, rejects classroom/organization-unit mismatches, verifies live
  plan-usage student capacity, writes `enterprise_users`,
  `enterprise_user_roles`, classroom student count, and sealed
  `student.created` audit evidence in one transaction, and returns a narrow
  snapshot-less student response for frontend/mobile hydration. The local
  contract now reports 141 canonical routes, 93 moved routes, and 48 missing
  write routes. Remaining closure is unchanged: no production flag enablement,
  external Worker deploy, live Hyperdrive probe, or protected live edge/session
  authority evidence has been captured for this route yet.

- 2026-06-26: Commit `2272eee` added the production-disabled Queue producer
  handoff for `POST /api/enterprise/ai/outbox-events/claim`. When
  `ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE=true`, the route requires
  `AI_OUTBOX_DISPATCH_QUEUE` before any claim mutation, commits the existing
  PostgreSQL claim transaction first, then publishes minimal dispatch messages
  with Cloudflare Queue `sendBatch`. Queue enqueue failure returns a redacted
  503 and recovery remains the stale-processing claim window. Production config
  keeps both the claim write-model flag and the producer enqueue flag disabled;
  creating/deploying the remote Queue and DLQ remains an explicit infrastructure
  approval step.

- 2026-06-26: Commit `103c0b9` added the Cloudflare API Worker
  `AI_OUTBOX_DISPATCH_QUEUE` consumer skeleton. The consumer is disabled in
  production config until protected live evidence is captured, validates the
  expected queue name and secret-free message contract, keeps real provider
  execution disabled until the Worker-safe credential/vault handoff is
  implemented, acks poison messages without opening PostgreSQL, records
  provider-not-configured gaps as retrying AI outbox transitions instead of
  fabricating provider success, and retries Queue messages after PostgreSQL
  rollback. `wrangler.api.jsonc` now declares the production producer,
  consumer, retry policy, and dead-letter queue for
  `digentra-classroom-ai-outbox-dispatch`; `verify:cloudflare-api-worker`
  checks those bindings.

## Immediate Next Slice

Start with phase 1 and phase 2 together because they unblock every other
production decision:

- Add one central production classifier.
- Add a strict production environment schema.
- Make `NODE_ENV=production` fail closed across enterprise state, DB, auth,
  SSO, AI, outbox, demo generation, and demo sessions.
- Add local-only `.env` support for developer commands without weakening
  production secret-manager requirements.
- Add tests proving missing/placeholder/weak production env fails at boot.

## Current Dirty Worktree Note

Before this report, the worktree already contained uncommitted ledger/security
baseline documentation updates from the previous hardening commit. Those edits
are retained and should be committed together with this report so the durable
project state stays aligned with the implementation plan.

## 2026-06-28 Cloudflare Worker SSO Claim Mapping Slice

Commit `8220ecc` moved `POST /api/enterprise/security/sso-claim-mappings` into
the Cloudflare/Hono API Worker PostgreSQL write path. The route remains
production disabled until live cutover evidence exists, is guarded by
`ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL=false`, refuses tenant-data
Hyperdrive caching, validates session authority against PostgreSQL
`enterprise_sessions`, requires `security.manage`, locks existing claim mapping
records plus the selected organization unit, writes the digest-sealed
`sso_claim_mapping` operational record, appends sealed
`sso.claim_mapping.upserted` audit evidence, and returns a narrow snapshot-less
mapping response for frontend/mobile hydration.

Local evidence now reports 141 canonical routes, 113 moved routes, and 28
remaining write routes. Remaining closure is unchanged: no production flag
enablement, external Worker deploy, live Hyperdrive probe, or protected live
edge/session authority evidence has been captured for this route yet.

## 2026-06-28 Cloudflare Worker SSO Hardening Slice

Commit `f08d3a4` moved `POST /api/enterprise/security/sso-hardening` into the
Cloudflare/Hono API Worker PostgreSQL write path. The route remains production
disabled until live cutover evidence exists, is guarded by
`ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL=false`, refuses tenant-data Hyperdrive
caching, validates session authority against PostgreSQL `enterprise_sessions`,
requires `security.manage`, locks tenant SSO settings, updates `settings.sso`,
upserts staff-domain and admin-group SSO claim mappings through the
digest-sealed operational-record path, appends sealed `sso.updated` and
`sso.claim_mapping.upserted` audit evidence, and returns a narrow snapshot-less
SSO hardening response for frontend/mobile hydration.

Local evidence now reports 141 canonical routes, 114 moved routes, and 27
remaining write routes. Remaining closure is unchanged: no production flag
enablement, external Worker deploy, live Hyperdrive probe, or protected live
edge/session authority evidence has been captured for this route yet.

## 2026-06-28 Cloudflare Worker Tenant Launch Sign-Off Slice

Moved `POST /api/enterprise/implementation/sign-off` into the Cloudflare/Hono
API Worker PostgreSQL write path. The route remains production disabled until
live cutover evidence exists, is guarded by
`ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL=false`, refuses tenant-data
Hyperdrive caching, validates the presented session token against PostgreSQL
`enterprise_sessions`, requires `implementation.manage`, and rejects malformed
acknowledgement/note payloads before opening PostgreSQL.

The Worker transaction locks the tenant launch profile, evaluates the live
launch evidence gate, locks and updates the `customer_success_plan` to adoption
through the digest-sealed operational-record path, appends sealed
`tenant.launch.signed_off` audit evidence, and rolls back on audit or
persistence failure. The response is read back from the PostgreSQL launch
evidence model instead of stale JSON state.

Local evidence now reports 141 canonical routes, 119 moved routes, and 22
remaining write routes. Remaining closure is unchanged: no production flag
enablement, external Worker deploy, live Hyperdrive probe, or protected live
edge/session authority evidence has been captured for this route yet.

## 2026-06-28 Cloudflare Worker Demo Session Closure Slice

Moved `POST /api/enterprise/auth/demo-session` to a Cloudflare/Hono API Worker
fail-closed route. The route remains production disabled by
`ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL=false`, refuses enabled tenant-data
Hyperdrive query caching, validates the bounded JSON body before any PostgreSQL
client can be opened, and returns `demo_session_creation_disabled` for otherwise
valid requests instead of minting a session.

This slice is intentionally a closure, not a live mutation path: in the
PostgreSQL-authoritative backend, self-service demo session creation is disabled
and must not become a Worker auth bypass. Local evidence now reports 141
canonical routes, 120 moved routes, and 21 remaining write routes after
verification. Remaining closure is unchanged: no production flag
enablement, external Worker deploy, live Hyperdrive probe, or protected live
edge/session authority evidence has been captured for the broader Worker target
yet.

## 2026-06-28 Cloudflare Worker Policy Readiness Hardening Slice

Moved `POST /api/enterprise/security/policy-readiness-hardening` into the
Cloudflare/Hono API Worker PostgreSQL write path. The route remains production
disabled until live cutover evidence exists, is guarded by
`ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL=false`, refuses
tenant-data Hyperdrive caching, validates the presented session token against
PostgreSQL `enterprise_sessions`, requires `security.manage`, rejects malformed
or oversized `{ note }` payloads before opening PostgreSQL, and does not use raw
`DATABASE_URL` secrets in the Worker.

The Worker transaction locks policy violations and launch work orders, creates
missing policy remediation work orders, completes active remediation work
orders, resolves linked and remaining violations, writes digest-sealed
operational records, appends sealed audit evidence, builds procurement/trust
evidence from PostgreSQL data, and rolls back on audit, evidence, or persistence
failure. The response rehydrates the legacy snapshot after commit so existing
frontend/mobile callers keep their contract without using stale JSON for writes.

Local evidence now reports 141 canonical routes, 121 moved routes, and 20
remaining write routes. Remaining closure is unchanged: no production flag
enablement, external Worker deploy, live Hyperdrive probe, or protected live
edge/session authority evidence has been captured for this route yet.
