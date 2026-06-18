# Enterprise API Contract

Digentra enterprise routes keep the legacy `success` envelope for web and mobile compatibility while adding structured diagnostics for production operations.

## Error Envelope

All enterprise route and validation failures should return:

```json
{
  "success": false,
  "error": "Human readable message.",
  "requestId": "req_or_api_id",
  "errorInfo": {
    "code": "validation_error",
    "message": "Human readable message.",
    "requestId": "req_or_api_id",
    "status": 400,
    "details": [
      {
        "field": "name",
        "message": "Name is required.",
        "code": "too_small"
      }
    ]
  }
}
```

`error` remains a string so existing clients keep working. New clients should prefer `errorInfo.code`, `errorInfo.requestId`, and `errorInfo.details` when present.

## Request Ids

Clients should send `x-digentra-request-id`. The server echoes it on failures and generates an `api_` id when the header is absent. Operators can use the same value to connect client errors, API logs, and audit evidence.

## Idempotency Keys

High-impact mutations that can create external side effects require an
`Idempotency-Key` header. `POST /api/enterprise/ai/jobs` binds the key to the
tenant, operation, method, path, and canonical request hash. Completed duplicate
requests replay the cached response with `x-digentra-idempotency-replayed:
true`; different payloads with the same key fail with 409, and in-flight keys
fail with 423 until their processing lock expires. Completed/failed idempotency
records expire after the database retention window and are pruned with
`npm run db:prune-idempotency`. PostgreSQL validates the stored `request_hash`
through `enterprise_api_idempotency_keys_request_hash_check`, and
`api-idempotency-request-hash-postgres` proves malformed hashes cannot enter the
replay ledger.

## AI Operations Evidence

`GET /api/enterprise/ai/operations-evidence` exposes archived AI operations
evidence from PostgreSQL operational records for administrators with
`security.manage`. The endpoint accepts `category`, `status`, `releaseGate`,
and `limit` filters, plus `exportProfile=procurement` or
`exportProfile=incident_review` to return an export bundle with included record
ids, category counts, failed/critical summaries, and profile-specific review
checklists.

The endpoint is read-only and does not expose raw readiness stdout, provider
secrets, local filesystem paths, or unscoped tenant data. Web and mobile clients
use `listEnterpriseAiOperationsEvidence` from
`src/features/enterprise/enterpriseApiAiJobs.ts`.

## Generated Contract

Run `npm run contract:enterprise-api` after changing `server/api` routes. The generator updates:

- `docs/openapi/enterprise-api.openapi.json`
- `docs/enterprise-api-coverage.md`
- `src/features/enterprise/enterpriseApiContract.ts`

`npm run verify:enterprise-api-contract` runs in the enterprise readiness gate and fails if the OpenAPI document, typed endpoint registry, or coverage matrix drift from the current route/client surface.

## Browser E2E Smoke

`npm run test:e2e:enterprise-ui` starts the enterprise API and Expo web app on
ephemeral local ports, then verifies:

- `/school` in a desktop viewport reads snapshot, audit, analytics, and progress
  analytics endpoints without console warnings or API failures.
- `/implementation` in a mobile viewport reads snapshot, audit, implementation
  readiness, and launch evidence endpoints without console warnings or API
  failures.

`DATABASE_URL=postgres://... npm run test:e2e:enterprise-ui:postgres` applies
migrations, imports the enterprise state, and runs the same browser flow with the
PostgreSQL read model enabled. The PostgreSQL variant also verifies
`/ai-operations` in a desktop viewport against AI jobs, media assets, model
configs, outbox events, policy decisions, provider credentials, and budget
endpoints.

`ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://... npm run verify:enterprise:postgres`
is the full PostgreSQL enterprise release gate. It includes unit tests, static
API and route coverage, database readiness, live restore/import verification,
AI provider governance, AI job ledger, policy preflight, media lifecycle, outbox dispatcher,
AI operations smoke, and the PostgreSQL browser E2E smoke.

## Validation

Zod validation failures must use `sendValidationError(response, parsed.error)` from `server/api/enterpriseRouteUtils.ts`. Use the optional custom message only when preserving an established public error string is important.

## Unexpected Errors

Unexpected server errors return `internal_error`. Production responses use `Unexpected server error.` and do not expose stack traces, SQL messages, provider keys, or other internal details.
