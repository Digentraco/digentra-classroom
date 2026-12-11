# Digentra Classroom

Digentra Classroom is a multi-tenant platform that helps teachers, schools and
districts create, review and deliver classroom resources (worksheets, quizzes
and other learning materials) with AI assistance, under institutional control
of identity, access, curriculum, approvals, data and audit.

> **Status: not production-ready.** The codebase is shared as-is for learning,
> reuse and contribution. Several launch blockers remain open; see
> [`docs/enterprise-production-readiness-gap-report.md`](docs/enterprise-production-readiness-gap-report.md)
> and [`docs/enterprise-hardening-ledger.md`](docs/enterprise-hardening-ledger.md)
> before running it anywhere real users or student data are involved.

## What is inside

| Area | Stack | Path |
| --- | --- | --- |
| App (iOS, Android, Web) | Expo, React Native, expo-router, Zustand, Zod | `src/`, `app.config.js` |
| API (Cloudflare Worker) | Hono on Cloudflare Workers | `cloudflare/api-worker.ts`, `wrangler.api.jsonc` |
| Edge router | Cloudflare Workers | `cloudflare/edge-router.ts`, `wrangler.jsonc` |
| Enterprise domain logic | TypeScript | `server/enterprise/` |
| Database | PostgreSQL with numbered migrations | `server/db/` |
| AI providers | OpenAI, Google Gemini, fal.ai with timeouts, retries, circuit breaker and failover | `server/ai/` |
| Authentication | Clerk or enterprise SSO (JWT), always resolved to a server-side session | `server/`, `cloudflare/` |
| Legacy Express API | Retired from production, kept for local reference | `server/legacy/` |

Design principles that the code enforces:

- **Tenant isolation first.** Individual teachers and school/district tenants
  are isolated; Postgres row-level security and tenant-scoped sessions back it.
- **An identity claim is not an authorization decision.** External identity
  only locates a tenant; the server-side session and membership decide access.
- **Tamper-evident audit.** Audit records are chained with SHA-256 hashes.
- **AI is a capability, not the authority.** Generation runs through governed
  jobs with provider resilience and safety policy.

## Getting started

Requirements: Node.js `22.23.1` (see `.node-version`), npm, Docker (for local
PostgreSQL). Wrangler is used for the Cloudflare Workers.

```bash
npm install
cp .env.example .env            # fill in only what you need
docker compose up -d postgres   # local PostgreSQL
npm run db:migrate              # apply migrations
```

Run without any AI provider key by enabling demo generation in `.env`:

```env
ALLOW_DEMO_GENERATION=true
```

Then start the API and the app:

```bash
npm run local:api:start   # local API on http://127.0.0.1:8787 (health: /health)
npm run web               # or: npm run ios / npm run android
```

Stop the local API with `npm run local:api:stop`.

## Tests and checks

```bash
npm test            # unit tests (Vitest)
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run scan:security
```

Many additional `verify:*` and `test:e2e:*` scripts in `package.json` check
specific enterprise contracts (route auth, tenant isolation, webhook signing,
idempotency, provider failover and more).

## Documentation

- [`Digentra Classroom.md`](Digentra%20Classroom.md): product and operating charter
- [`AGENTS.md`](AGENTS.md): engineering constraints every change must keep
- [`docs/`](docs/): architecture, API contract ([OpenAPI](docs/openapi/enterprise-api.openapi.json)),
  authorization, deployment, observability, security baseline and runbooks

## Contributing

Issues and pull requests are welcome. Please read `AGENTS.md` first: changes
must preserve tenant isolation, authorization, audit and transaction behavior,
and come with tests.

## Security

Please do not open public issues for security problems. See
[`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE) © Digentra
