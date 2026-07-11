# Digentra Classroom — Project Memory

This file is the project's persistent memory for AI agents and human collaborators.
Read it before making any change. It records the non-negotiable enterprise
constraints that must survive every refactor, feature, and bug fix.

---

## TL;DR

Digentra Classroom is an enterprise multi-tenant SaaS that evolved from a teacher-mode MVP
into a full school/district platform. Every change must preserve the enterprise contract.
If a change conflicts with a constraint below, the constraint wins — find another way.

## Current Working Protocol

1. Start from current evidence: `git status --short`, `git log --oneline -8`,
   the relevant `work/*-report.json`, and the active plan. Never trust a cached
   line/test/route count when it is cheap to regenerate.
2. Read current rules in this file, product scope and launch meaning in
   `Digentra Classroom.md`, and current blockers in
   `docs/enterprise-hardening-ledger.md`.
   Open `docs/enterprise-change-log/README.md` only when historical commit
   context is needed, then read only the relevant day.
3. Use test-first, bounded runtime slices. Preserve auth, tenant GUC/RLS,
   transaction, audit, response, and feature-flag behavior unless a separately
   approved behavior change explicitly owns that scope.
4. For the active Worker split, implementation uses the current primary model
   at extra-high reasoning. Before editing a slice, map its complete runtime
   path and acceptance matrix: declaration/type ownership, every import and
   consumer, aliases and mutation sites, return/response sinks, enterprise
   control boundaries, direct and retained integration tests, deliberately
   invalid fixtures, verifier ownership, and line-ratchet impact.
5. Close every item in that acceptance matrix in the same slice and rerun the
   affected focused checks plus the full required local gate set before commit.
   Independent review is not a routine per-slice gate and must not substitute
   for upfront design; use it only when the user explicitly requests it. Keep
   runtime, continuity documentation, and ledger indexing atomic and separately
   reviewable. Do not amend away the evidence trail.
6. Push, deploy, publish, mutate credentials, or change remote resources only
   after an explicit user request. Local dry-runs and read-only inspection do
   not imply production approval.
7. When reporting security work, describe the exact attempted action, trust
   boundary, expected denial, and evidence instead of relying on ambiguous
   shorthand labels.
8. After editing a daily change log, run
   `npm run docs:sync-enterprise-change-log` before continuity verification.

---

## 🚨 Enterprise Constraints (DO NOT BREAK)

These are non-negotiable. Any PR that violates one is **rejected**, no matter how
clean the code looks.

### 1. Multi-tenancy
- **Every** new query must be tenant-scoped via `app.tenant_id` GUC + Postgres RLS.
- No raw SQL that bypasses the tenant context.
- Never reintroduce seed identity fallback (`tenant_northview`, `user_001`) in production routes.
- `shouldUsePostgresEnterpriseState()` must be `true` in production for any AI work.

### 2. Authentication & Session
- **Production external identity is Clerk-first.** Clerk JWT (JWKS verify, issuer, audience
  `digentra-classroom-api`) → exchange → PostgreSQL-backed Digentra session.
- Clerk org/custom claims **may map** to a tenant; they must **never override** server-side
  tenant/session row or bypass RLS.
- Web session cookie: `__Host-digentra-enterprise-session-token` —
  HttpOnly + Secure + SameSite=Strict + Path=/ + **no Domain** + browser `credentials=include`.
- Native session proof: `x-digentra-session-token` header from SecureStore (variant-scoped keychain).
- In production, **never** send persistent session-token headers for web requests; browser uses cookie.
- `IS_ENTERPRISE_PRODUCTION_BUILD=true` + non-`production` mobile variant → throw at startup.

### 3. Authorization Gates
Every `/api/enterprise/*` route and `/api/generate-resource` must use one of:
- `getEnterpriseActorWithPermission` for normal authenticated routes.
- `getEnterpriseRequestContext` only for auth bootstrap routes.
- Signed IdP webhook validation for directory sync.
- Signed fal.ai webhook validation + explicit `x-digentra-tenant-id` (no seed fallback).

Object-level authorization is a separate production contract for:
assignment delivery, approval status, template versioning, data exports,
data subject requests, roster sync, RBAC user roles, access review,
compliance policy, organization unit mutations.

### 4. Idempotency
- Mutations that create external side effects require `Idempotency-Key`.
- Bound to tenant + operation + method + path + canonical request hash.
- Different payload with same key → 409. In-flight key → 423.

### 5. Webhook Replay Defense
- After signature verification, before business side effects.
- fal.ai: persist provider event ids in PostgreSQL webhook ledger; duplicate → return cached.
- IdP directory: derive replay key from signed job + timestamp + signature + canonical payload.

### 6. AI Safety Governance
- **Every** AI generation is recorded with `evaluationId`, `status`, `riskLevel`, `flags`,
  `modelProvider`, `teacherReviewRequired`, provenance (`promptPolicyVersion`, `inputFingerprint`).
- `enforceAiGenerationPolicyPreflight` runs before model call.
- `recordAiSafetyEvaluation` runs after, before response.
- AI operations evidence archived into `enterprise_operational_records`
  (`ai_evaluation_regression_evidence`, `ai_provider_failover_evidence`,
  `ai_provider_observability_evidence`).

### 7. AI Provider Resilience
- `withAiProviderResilience` wrapper mandatory.
- Configured: `circuit_failure_threshold=5`, `circuit_window_ms=60000`,
  `retry_max_attempts=2`, `failover_max_attempts=2`, `bulkhead_max_concurrent=20`,
  `timeout_ms=60000`, `order=google,openai,fal`.
- Provider failover attempt metadata persisted redacted.

### 8. Database Posture
- 5 DB roles, least privilege: `digentra_app / migrator / backup / restore / owner`.
- Append-only audit log (`enterprise_audit_log`) — UPDATE/DELETE blocked at DB level.
- Payload digest (SHA-256) enforced on `enterprise_operational_records`
  with `validate_*_integrity` CHECK constraints.
- Tenant relationship integrity enforced.
- Migrations: append-only, never edit history.
- Backup: encrypted, restore drill mandatory, PITR enabled.

### 9. Observability & Logging
- Every response carries `x-digentra-request-id` (echoed or generated `api_*` / `web_*`).
- Structured JSON logs: timestamp, level, request id, method, path, status, latency,
  `identityContext=enterprise_audit_log`.
- **Never** log spoofable identity headers (`x-digentra-tenant-id`, `x-digentra-user-id`).
- `/ready` and `/metrics` in production: redact DB internals (no names, role names, raw errors,
  tenant table names) — counts, status codes, failure codes, timeout posture only.
- `/metrics` in production requires `ENTERPRISE_METRICS_ACCESS_TOKEN`
  (Bearer or `x-digentra-metrics-token`); uses `timingSafeEqual`.
- Production `/ready` fails closed when auth/session, SSO, AI providers, outbox,
  worker, or metrics deps are not configured.

### 10. Security Headers, CORS, Rate Limit
- `secureHeaders` (Hono) / custom security headers middleware (Express).
- CORS restricted via `CORS_ALLOWED_ORIGINS` (never `*` in production).
- Rate limit on `/api/enterprise` and `/api/generate-resource`; in production
  store **must** be `postgres` (not in-memory).

### 11. Evidence Manifests
- All evidence files use **SHA-256 digests**, references under `work/`.
- **Never** embed raw metric payloads, logs, traces, headers, provider exports,
  response bodies, cookies, or credentials in evidence files.
- Production evidence requires reviewer/change-ticket approval.

### 12. CI/CD Gate Order (do not reorder)

- `scripts/verify/enterprise-production-readiness.mjs` is the canonical ordered
  local/release gate list. Do not duplicate that evolving list in prose.
- `.github/workflows/enterprise-readiness.yml` is the canonical protected
  workflow order and environment mapping.
- `verify:enterprise-continuity-ledger` transitively requires
  `verify:enterprise-documentation-architecture`, so daily history integrity is
  part of release continuity without creating a parallel approval path.
- Production deployment requires the full release gate green, manual
  `workflow_dispatch` with `confirm_cloudflare_production=true`, a change
  ticket, and the previous Worker version id.
- Never skip, reorder, or convert a required check to optional merely to make a
  release pass.

### 13. OpenAPI Contract
- After changing `server/api` routes: `npm run contract:enterprise-api`.
- Updates `docs/openapi/enterprise-api.openapi.json` + coverage matrix + typed client.
- `verify:enterprise-api-contract` fails if drift detected.

### 14. Mobile Identity
- Three variants — `development`, `preview`, `production`.
- Each has its own bundle ID / package / scheme / keychain service.
- `IS_ENTERPRISE_PRODUCTION_BUILD=true` requires `production` variant — startup throws otherwise.
- `EXPO_PUBLIC_API_BASE_URL` in production: HTTPS only, no creds, no query,
  no local/demo/reserved hostnames — startup throws otherwise.

---

## 🧭 Refactor Rules (When Reshaping Code)

When refactoring (e.g. breaking monoliths, splitting modules), preserve these:

1. **Test-first split** — move the test with the module, run, then commit.
   Never split code before tests follow.
2. **Atomic commits** — one module = one commit. Never "big-bang" PRs.
3. **CI gate must stay green** after each commit. Don't disable gates to make CI pass.
4. **No new env vars or feature flags without updating**
   `cloudflare/api-worker/workerConfig.ts` (`ApiWorkerBindings` + `loadConfig`),
   its tests, the relevant Wrangler environment, and the production/Worker
   `verify:*` gates.
5. **No bypass routes** — never add a route that skips `getEnterpriseActorWithPermission`.
6. **Type-safety preserved** — keep Zod validation at every route boundary.
7. **Bundle budget** — `cloudflare/api-worker.ts` final target ≤ 2,000 lines
   (Wave 10 of `docs/enterprise-worker-monolith-split-plan.md`). CI enforces a
   monotonic ratchet today via `checkApiWorkerEntrypointLineBudget` in
   `scripts/verify/cloudflare-api-worker-contract.mjs`
   (`apiWorkerMaxLines`) — read the current value from source/report, lower it
   at every wave-closing slice, and never raise it.
8. **Backward-compatible API** — `success: true` envelope must remain.
   New clients prefer `errorInfo.code / requestId / details` but legacy keeps working.
9. **Schema migrations** are append-only. Never drop a column without
   `validate_*_integrity` + multi-phase deploy.
10. **Evidence is the source of truth** for "is this safe to deploy?". Code review alone is insufficient.

---

## 📂 Where Things Live

```
src/                              Mobile (Expo + RN + Router)
src/app/                          Typed route entrypoints
src/screens/                      Screen bileşenleri
src/components/                   Paylaşılan UI (EnterpriseRouteGuard dahil)
src/features/resource-generation/ Core AI flow (resource.generate)
src/features/enterprise/          Enterprise feature modules + tests
src/storage/                      AsyncStorage + SecureStore
src/config/appConfig.ts           Runtime config (variant + production guard'ları)
src/theme/                        colors / typography / spacing

server/                           Legacy Node + Express backend
server/api/                       Route handlers
server/ai/                        AI model çağrısı + outbox + provider governance
server/db/                        pg pool + migrations + RLS helpers
server/enterprise/                Domain logic (auth, AI, governance, …)
server/middleware/                Security headers + rate limit + observability
server/prompts/                   Prompt şablonları
server/schemas/                   Zod schema'ları

cloudflare/                       Modern edge (Hono + Workers)
cloudflare/api-worker.ts          ⚠️ Monolith — refactor hedefi
cloudflare/edge-router.ts         Auth/routing shell

scripts/                          Build / ci / contracts / db / deploy / dev / e2e / smoke / verify
docs/                             Enterprise dokümanları + openapi/
docs/enterprise-change-log/       Günlük append-only değişiklik kayıtları + indeks
work/                             Evidence + screenshots + JSON reports (sha256)
```

---

## 🛠 Useful Scripts (mental model)

| Prefix | Meaning | Run on |
|---|---|---|
| `verify:*` | Static + dynamic contract gates | CI + pre-release |
| `smoke:*` | Runtime smoke per enterprise module | Local + CI |
| `db:*` | Migrations, backups, restore drills | Local + CI |
| `db:verify:live` | Full live PostgreSQL verifier | CI + manual |
| `verify:enterprise:production-release` | The release gate | Pre-deploy |
| `verify:enterprise-documentation-architecture` | Daily history/index integrity | Local + CI through continuity |
| `docs:sync-enterprise-change-log` | Rebuild daily metadata and newest-first index | After daily log edits |
| `verify:cloudflare-protected-deployment:env` | Protected deploy gate | Manual dispatch |
| `contract:enterprise-api` | Regenerate OpenAPI | After route change |

---

## 🧪 When in Doubt

1. Check the canonical `docs/enterprise-*.md` for current rules, then use
   `docs/enterprise-change-log/README.md` to open only the relevant day.
2. Run `npm run verify:<area>` — the contract verifier tells you what's wrong.
3. Trust the verifier output + `work/*-report.json` over any narrative doc for
   "what is the current state" — generated reports and CI gates are the source
   of truth for route/migration counts.
4. Look at a sibling feature in `server/enterprise/` or `src/features/enterprise/`
   that already does the right thing — copy the pattern.
5. If still unsure, **fail closed**: throw on missing config, reject the request,
   return 503 with no secrets. Never degrade silently in production.

---

## 🔒 Hardening Status Semantics (Critical)

From `docs/enterprise-hardening-ledger.md`. Read before touching any Partial
row; use the daily change-log index only when historical commit context is
needed.

- **Partial** = control is coded + tested, but **blocked on external dependency**
  (real prod credentials, managed provider, prod IdP/JWKS, prod catalog audit,
  live migration run, real backup/restore evidence). Cannot be Closed in code
  alone.
- **Closed** = scoped control is complete **and** verified with live evidence.
  A Closed M-row reduces the parent C/H risk but does NOT close the parent
  until every remaining closure condition for that parent is also proven
  with live evidence.
- **Local unit tests, static contract tokens, partial hardening** = **cannot**
  close a Partial row. Don't present them as production readiness.
- **Refactor ≠ security sprint.** During code reorganization, controls must
  stay at the **same level** — neither strengthened (out of scope, risks
  invalidating evidence chain) nor weakened (regressions to source-token
  theater or fail-closed verifier behavior). Move tests with code, atomic
  commits, CI gates green, coverage delta visible.
- **Hardening accumulates, then closes in batches.** Ekip pattern'i: birikim
  → toplu kanıt → cutover. Tek satır değişiklik bütün evidence chain'i
  invalidate edebilir. Toplu PR stratejisi (`M9-M15 in single PR`) tercih
  ediliyor.

---

_Last updated: 2026-07-11 — daily documentation architecture and current Worker ratchet recorded._
