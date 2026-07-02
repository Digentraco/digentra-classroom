# Enterprise Agent Execution Backlog

Generated on 2026-06-30 after the five read-only agent audits. This file is
the working order for the next enterprise hardening passes. When context is
reset, resume from the first unchecked P0 item in this file, then update the
status and commit the change.

Recent completed slice:

- 2026-07-02 Worker webhook event primitive module split
  - Extracted Worker FAL webhook event PostgreSQL row projection, provider
    normalization, status normalization, header/payload object validation,
    recursive secret-field rejection, tenant-row authority, received/processed
    temporal invariants, and failed-event error-message enforcement from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/webhookEventPrimitives.ts`.
  - Kept the FAL webhook route, signed webhook verification, request payload
    parsing, PostgreSQL replay/idempotency ledger, budget commit, job/media
    mutations, outbox writes, tenant RLS, transaction helper use, and response
    envelopes in `cloudflare/api-worker.ts`. Endpoint contracts and side-effect
    ordering are unchanged.
  - Added direct primitive tests for tenant-scoped row projection, cross-tenant
    rejection, non-FAL and malformed provider rejection, future `receivedAt`,
    processed-before-received rejection, received/processed status timestamp
    mismatches, failed-without-error rejection, authorization/header secret
    rejection, webhook-secret payload rejection, object-shape validation, and
    invalid status rejection.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the
    webhook event primitive module and must not re-embed the extracted webhook
    event row helpers. Verification passed: focused webhook event primitive +
    Worker FAL webhook route tests 11/11 across 2 files with 974 unrelated
    tests skipped, `npm run verify:cloudflare-api-worker` passed 29/29 with 23
    Worker test files and 1076/1076 tests, full `npm test` passed 454/454 files
    and 3735/3735 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. The Worker route
    tests use a fake PostgreSQL client for deterministic SQL ordering,
    rollback, and leak regression proof; this is local-safe regression evidence
    and not live production evidence. No Cloudflare remote resource, Clerk
    resource, KMS resource, object-storage bucket, fal.ai remote job, provider
    secret, Datadog/Sentry/PostHog remote project, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `637e11d`.

- 2026-07-02 Worker media asset primitive module split
  - Extracted Worker AI media asset PostgreSQL row projection, storage provider
    and lifecycle status normalization, byte-size normalization, checksum
    validation, tenant-row authority, metadata secret-field rejection, and
    created/deleted temporal invariants from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/mediaAssetPrimitives.ts`.
  - Kept the media asset list/access/lifecycle routes, signed access helper,
    lifecycle mutation transaction, PostgreSQL SQL, tenant RLS, session
    authority, `security.manage`/`resource.generate` authorization, outbox
    writes, and response envelopes in `cloudflare/api-worker.ts`. Endpoint
    contracts and side-effect ordering are unchanged. This continues the scoped
    strategy: only pure boundary/projection/policy logic is extracted when it
    improves direct testability and verifier coverage.
  - Added direct primitive tests for tenant-scoped row projection, cross-tenant
    rejection, future `createdAt`, deleted/non-deleted lifecycle timestamp
    mismatches, deletion-before-creation rejection, checksum validation,
    metadata secret rejection, invalid storage provider/status values, and
    unsafe/negative byte-size inputs.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the media
    asset primitive module and must not re-embed the extracted media asset row
    helpers. Verification passed: focused media asset primitive + Worker media
    asset route tests 31/31 across 2 files with 954 unrelated tests skipped,
    `npm run verify:cloudflare-api-worker` passed 28/28 with 22 Worker test
    files and 1073/1073 tests, full `npm test` passed 453/453 files and
    3732/3732 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, object-storage bucket,
    fal.ai remote job, provider secret, Datadog/Sentry/PostHog remote project,
    or managed PostgreSQL smoke was touched by this local-safe monolith-refactor
    slice. Code commit: `eb76958`.

- 2026-07-02 Worker AI job primitive module split
  - Extracted Worker AI generation job PostgreSQL row projection, job status
    and cost/latency normalization, terminal-state timestamp invariants,
    tenant-row authority, submit-request body parsing, recursive
    input/metadata secret and inline-binary rejection, HTTPS webhook URL
    validation, provider default mapping, and bounded payload traversal from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiJobPrimitives.ts`.
  - Kept the AI job submission/list/detail routes, idempotency, budget
    reservation/commit/release, provider credential lookup, PostgreSQL SQL,
    tenant RLS, transaction helper use, session authority, route quota,
    outbox writes, and response envelopes in `cloudflare/api-worker.ts`.
    Endpoint contracts are unchanged. This slice does not mean every Worker
    function will become a primitive; only pure boundary/projection/policy
    logic is being extracted when it improves direct testability and verifier
    coverage.
  - Added direct primitive tests for tenant-scoped row projection, cross-tenant
    rejection, future/invalid temporal ordering, terminal-state `completedAt`
    enforcement, output/input/metadata secret rejection, invalid job status and
    numeric values, bounded submit request parsing, malformed content type,
    unknown body keys, secret-named fields, base64/binary/data-URL rejection,
    HTTPS-only webhook URLs, cycle/breadth guards, and provider default mapping.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the AI job
    primitive module and must not re-embed the extracted job row/request
    parser helpers. Verification passed: focused AI job primitive + Worker AI
    jobs route tests 25/25 across 2 files with 962 unrelated tests skipped,
    `npm run verify:cloudflare-api-worker` passed 27/27 with 21 Worker test
    files and 1070/1070 tests, full `npm test` passed 452/452 files and
    3729/3729 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, object-storage bucket,
    fal.ai remote job, provider secret, Datadog/Sentry/PostHog remote project,
    or managed PostgreSQL smoke was touched by this local-safe monolith-refactor
    slice. Code commit: `fdc8c8c`.

- 2026-07-02 Worker AI provider observability primitive module split
  - Extracted Worker AI provider observability model/job keying, policy
    normalization, quantile/average/ratio math, SLA status classification,
    expected-cost resolution, cost-anomaly construction, severity-ordered
    anomaly sorting, and deterministic report/recommendation construction from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiProviderObservabilityPrimitives.ts`.
  - Kept the AI provider observability route, query parsing,
    `security.manage` authorization, PostgreSQL SQL, tenant RLS,
    transaction helper use, session authority, model/job row projection, and
    response envelopes in `cloudflare/api-worker.ts`. Endpoint contracts are
    unchanged.
  - Added direct primitive tests for deterministic SLA metrics, critical and
    warning cost anomalies, insufficient/degraded/breached/on-track status
    classification, numeric policy coercion, invalid observability keys,
    expected-cost fallback order, direct cost-anomaly construction, deterministic
    model sorting, and critical-first anomaly ordering.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the AI
    provider observability primitive module and must not re-embed the extracted
    policy/math/SLA/cost-anomaly/report helpers. Verification passed: focused
    AI provider observability primitive + Worker route tests 10/10 across 2
    files with 976 unrelated tests skipped, `npm run verify:cloudflare-api-worker`
    passed 26/26 with 20 Worker test files and 1065/1065 tests, full `npm test`
    passed 451/451 files and 3724/3724 tests, and `npm run typecheck`, `npm run
    lint`, `npm audit --audit-level=moderate`, and `git diff --check` passed.
    No Cloudflare remote resource, Clerk resource, KMS resource,
    object-storage bucket, fal.ai remote job, provider secret,
    Datadog/Sentry/PostHog remote project, or managed PostgreSQL smoke was
    touched by this local-safe monolith-refactor slice. Code commit:
    `3f8dda7`.

- 2026-07-02 Worker AI operations evidence primitive module split
  - Extracted Worker AI operations evidence category/status/export-profile
    authority, operational-record digest verification, PostgreSQL row
    normalization, tenant-scoped payload projection, release-gate/source-report
    validation, and incident/procurement export summary construction from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiOperationsEvidencePrimitives.ts`.
  - Kept the AI operations evidence route, query parsing,
    `security.manage` authorization, PostgreSQL SQL, tenant RLS,
    transaction helper use, session authority, and response envelopes in
    `cloudflare/api-worker.ts`. Endpoint contracts are unchanged.
  - Added direct primitive tests for digest-sealed row projection, digest
    mismatch rejection, cross-tenant payload rejection, record-type/category
    mismatch rejection, invalid source action, invalid timestamps, query-row
    normalization, enum-like field validation, checks/source-report validation,
    and incident/procurement export summaries.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the AI
    operations evidence primitive module and must not re-embed the extracted
    evidence payload/projection/export helpers. Verification passed: focused
    AI operations evidence primitive + Worker route tests 11/11 across 2 files
    with 975 unrelated tests skipped, `npm run verify:cloudflare-api-worker`
    passed 25/25 with 19 Worker test files and 1061/1061 tests, and
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, object-storage bucket, fal.ai remote job, provider
    secret, Datadog/Sentry/PostHog remote project, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `150bdb4`.

- 2026-07-02 Worker AI model config primitive module split
  - Extracted Worker AI model config provider/modality/status validation,
    policy-object validation, PostgreSQL row projection, tenant-row authority,
    and global fallback row handling from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiModelConfigPrimitives.ts`.
  - Kept AI model config read/write/rollback routes, query parsing, request
    body validation, PostgreSQL SQL, tenant RLS, transaction helper use,
    provider defaults, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts`. Endpoint contracts and response envelopes are
    unchanged.
  - Added direct primitive tests for tenant-scoped row projection, global
    fallback rows without invented tenant authority, cross-tenant rejection,
    missing/malformed/corrupt row fields, invalid provider/modality/status
    values, invalid timestamps, and policy-object corruption.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the AI
    model config primitive module and must not re-embed the extracted model
    config payload/projection helpers. Verification passed: focused model config
    primitive + Worker model config tests 986/986 across 2 files, `npm run
    verify:cloudflare-api-worker` passed 24/24 with 18 Worker test files, and
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, object-storage bucket, fal.ai remote job, provider
    secret, or managed PostgreSQL smoke was touched by this local-safe
    monolith-refactor slice. Code commit: `97ec73b`.

- 2026-07-02 Worker AI budget primitive module split
  - Extracted Worker AI budget decimal parsing, `NUMERIC(12,4)` cost-policy
    validation, tenant monthly budget summary construction, and guarded budget
    commit row assertion from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiBudgetPrimitives.ts`.
  - Kept the sync generate-resource route, signed fal.ai webhook route,
    PostgreSQL budget SQL, tenant RLS, transaction helper use, idempotency
    cleanup behavior, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts` through caller-owned error factories. Endpoint
    contracts and response envelopes are unchanged.
  - Added direct primitive tests for decimal cent normalization, non-finite
    rejection, cost-policy exponent/overprecision/negative/overrange
    rejection, strongest tenant budget selection across approved-model policy
    rows, bounded summary math, and fail-closed budget commit overrun errors.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the AI
    budget primitive module and must not re-embed the extracted budget parser,
    cost-policy, summary, or commit assertion helpers. Verification passed:
    focused AI budget + Worker overrun tests 987/987 across 2 files, `npm run
    verify:cloudflare-api-worker` passed 23/23 with 17 Worker test files, and
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, object-storage bucket, fal.ai remote job, provider
    secret, or managed PostgreSQL smoke was touched by this local-safe
    monolith-refactor slice. Code commit: `120a9b5`.

- 2026-07-02 Worker approval submission primitive module split
  - Extracted Worker approval submission request parsing, generated-resource
    validation, safe-text/id validation, allowed resource/subject sets,
    content-type/body-size guards, future `createdAt` rejection, resource/input
    subject and resource-type consistency, risk-flag limits, and
    `template_version` required-field invariants from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/approvalSubmissionPrimitives.ts`.
  - Kept the approval submission route, approval policy decision, PostgreSQL
    write model, tenant RLS, route quota/auth helper, audit behavior,
    transaction helper use, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts` through caller-owned error factories. Endpoint
    contracts and response envelopes are unchanged.
  - Added direct primitive tests for bounded valid request bodies, invalid
    extra keys, invalid content type, future generated-resource timestamps,
    resource/input mismatch rejection, template-version invariant enforcement,
    reusable safe text/id validators, control-character rejection, and
    Worker-style error factory preservation.
  - Updated `verify:cloudflare-api-worker` so the Worker must import the
    approval submission primitive module and must not re-embed the extracted
    body-key/resource parser helpers. Verification passed: focused approval
    submission + AI provider credential primitive tests 9/9,
    `npm run verify:cloudflare-api-worker` passed 22/22 with 16 Worker test
    files and 1046/1046 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, object-storage
    bucket, fal.ai remote job, provider secret, or managed PostgreSQL smoke was
    touched by this local-safe monolith-refactor slice. Code commit: `95ce3c8`.
  - Follow-up carried forward from the user X.com incident review: AI
    cost/credit abuse must remain a separate production gate, with server-side
    quota reservation before provider calls, tenant/user spend ledgers, provider
    hard caps, signed webhook reconciliation, anomaly alerting, and no client
    or public DB permission capable of granting credits.

- 2026-07-02 Worker AI provider credential primitive module split
  - Extracted Worker AI provider credential response projection, provider key,
    credential status/type, allowed modality validation, rotation metadata
    allow-listing, and secret-reference preview hashing from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiProviderCredentialPrimitives.ts`.
  - Kept AI provider credential read/write routes, DB-backed session authority,
    tenant RLS, provider credential upsert/rotation SQL, audit behavior,
    transaction helper use, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts`. The endpoint contract remains unchanged, but
    raw `secret_ref` values are now covered by direct projection tests proving
    only `scheme:configured:<sha256-prefix>` previews leave the primitive.
  - Added direct tests for PostgreSQL row projection without raw secret
    disclosure, env/vault/KMS-style preview scheme normalization,
    cross-tenant row rejection, disabled/lifecycle invariants, rotation
    invariant failures, invalid timestamps, invalid modalities, invalid
    credential type/provider key/status, de-duplicated modalities, and metadata
    allow-listing that drops raw provider payloads.
  - Verification: focused credential + AI outbox + fal payload primitive tests
    passed 13/13, `npm run verify:cloudflare-api-worker` passed 21/21 with 15
    Worker test files and 1041/1041 tests, and `npm run typecheck`, `npm run
    lint`, `npm audit --audit-level=moderate`, and `git diff --check` passed.
    No Cloudflare remote resource, Clerk resource, KMS resource, object-storage
    bucket, fal.ai remote job, provider secret, or managed PostgreSQL smoke was
    touched by this local-safe monolith-refactor slice. Code commit: `c8ec277`.

- 2026-07-02 Worker fal.ai webhook payload primitive module split
  - Extracted Worker fal.ai webhook payload parsing, persistence sanitization,
    media-asset derivation, provider error redaction, signed-header regexes,
    content-type/size/depth/breadth limits, cost/latency normalization, and
    deterministic storage-key/checksum helpers from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/falWebhookPayloadPrimitives.ts`.
  - Kept the fal.ai webhook route, signature verification, tenant header gate,
    PostgreSQL webhook ledger, DB-backed job update, media asset upsert,
    outbox enqueue, transaction helper use, tenant RLS, and
    `WorkerAuthorizationError` ownership in `cloudflare/api-worker.ts` through
    caller-owned error factories. Endpoint contracts and response envelopes are
    unchanged.
  - Added direct fal payload primitive tests for bounded JSON parsing, invalid
    content type, oversized `Content-Length`, malformed JSON, depth and
    breadth rejection, URL credential/query/hash stripping, webhook payload and
    header allow-list redaction, generated image/audio/3D media rows,
    deterministic fal storage keys, checksum normalization/fallback, status and
    request-id normalization, provider cost/latency limits, provider error
    redaction, and signed webhook header regexes. Hardened the existing webhook
    signature tests so tampered signatures always differ instead of sometimes
    replacing the final character with the same value.
  - Verification: focused fal payload + webhook primitive tests passed 10/10,
    focused fal payload + webhook + AI outbox primitive tests passed 14/14,
    `npm run verify:cloudflare-api-worker` passed 20/20 with 14 Worker test
    files and 1037/1037 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, object-storage bucket, fal.ai
    remote job, or managed PostgreSQL smoke was touched by this local-safe
    monolith-refactor slice. Code commit: `9f45287`.

- 2026-07-02 Worker AI outbox event primitive module split
  - Extracted Worker AI outbox event payload and PostgreSQL row parsing
    primitives from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/aiOutboxEventPrimitives.ts`: outbox secret-field
    detection, payload depth/breadth/cycle limits, event-status validation,
    attempts normalization, tenant-scoped row projection, and timestamp
    fail-closed validation.
  - Kept all route handlers, SQL statements, DB-backed session authority,
    tenant RLS, transaction helper use, dispatch-result persistence, queue
    consumer flow, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts`. Existing endpoint contracts and response
    envelopes are unchanged; the refactor makes the outbox event boundary
    directly testable while preserving runtime behavior.
  - Added direct primitive tests for bounded safe payloads, camelCase and
    snake_case secret-shaped fields, nested secret fields, payload depth,
    500-entry breadth limits, circular payloads, valid PostgreSQL row mapping,
    cross-tenant row rejection, future `created_at`, invalid temporal ordering,
    `sent` rows without `processed_at`, secret-bearing row payloads, and
    negative attempts. Extended `verify:cloudflare-api-worker` to enforce that
    the Worker imports this primitive module and does not re-embed the extracted
    local functions.
  - Verification: focused AI outbox event + media asset primitive tests passed
    8/8, `npm run verify:cloudflare-api-worker` passed 19/19 with 13 Worker
    test files and 1032/1032 tests, and `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, object-storage
    bucket, or managed PostgreSQL smoke was touched by this local-safe
    monolith-refactor slice. Code commit: `b49e1bd`.

- 2026-07-02 Worker media asset access module split
  - Extracted Worker media asset access/signing primitives from
    `cloudflare/api-worker.ts` into `cloudflare/api-worker/mediaAssetAccess.ts`:
    media access expiry calculation, RFC3986 path/query encoding,
    AWS4/SigV4 timestamp generation, R2/S3-compatible signed GET URL creation,
    local media URL creation, remote storage configuration validation, and
    production HTTPS enforcement for local-media base URLs.
  - Kept the media-asset read route, DB-backed session authority, tenant RLS,
    `resource.generate` authorization, Hyperdrive cache guard, PostgreSQL
    asset availability checks, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts` through caller-owned error factories. The helper
    uses S3-compatible SigV4 for R2/S3-style object storage; this does not
    change the storage-provider decision and does not move tenant database state
    into object storage.
  - Added direct media access tests for deterministic expiry/path/query
    encoding, R2 default endpoint signing via `CLOUDFLARE_ACCOUNT_ID`, secret
    non-disclosure, local provider access, production HTTPS enforcement, missing
    remote storage config, and non-HTTPS remote endpoint rejection. The local
    provider now preserves path components in `ENTERPRISE_MEDIA_LOCAL_BASE_URL`
    instead of dropping them when the asset path is appended.
  - Verification: `cloudflare/api-worker/mediaAssetAccess.test.ts` passed 4/4,
    focused media+webhook primitive tests passed 9/9, `npm run
    verify:cloudflare-api-worker` passed 18/18 with 12 Worker test files and
    1028/1028 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, object-storage bucket, or managed
    PostgreSQL smoke was touched by this local-safe monolith-refactor slice. Code
    commit: `392a2c0`.

- 2026-07-02 Worker webhook primitive module split
  - Extracted Worker webhook/HMAC primitives from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/webhookPrimitives.ts`: HMAC-SHA256 signing,
    hex encoding, signature normalization, signed webhook header validation,
    canonical webhook JSON serialization, IdP directory webhook replay-key
    derivation, IdP directory signature verification, and AI provider webhook
    signature verification.
  - Kept request payload parsing, route-level tenant/header policy, PostgreSQL
    webhook ledgers, and `WorkerAuthorizationError` ownership in
    `cloudflare/api-worker.ts` through caller-owned error factories. Reused the
    same HMAC/hex primitive for existing R2/S3-compatible media asset SigV4 URL
    signing without changing the storage-provider decision or moving tenant
    database state into object storage.
  - Strengthened `cloudflare/api-worker/ssoJwtPrimitives.test.ts` so the
    tampered-token negative test changes the JWT payload while keeping the old
    signature, avoiding base64url trailing-bit flakiness. Extended
    `verify:cloudflare-api-worker` to enforce the webhook primitive boundary and
    include `cloudflare/api-worker/webhookPrimitives.test.ts` in the Worker
    behavior gate.
  - Verification: `cloudflare/api-worker/webhookPrimitives.test.ts` passed 5/5,
    focused SSO+webhook primitive tests passed 9/9, `npm run
    verify:cloudflare-api-worker` passed 17/17 with 11 Worker test files and
    1024/1024 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, object-storage bucket, or managed
    PostgreSQL smoke was touched by this local-safe monolith-refactor slice. Code
    commit: `b7fe279`.

- 2026-07-02 Worker SSO JWT primitive module split
  - Extracted Worker SSO JWT/JWKS primitives from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/ssoJwtPrimitives.ts`: bounded JWT proof
    extraction from Authorization and `X-Digentra-SSO-JWT`, JWKS parsing,
    allowed algorithm selection, WebCrypto RSA-PKCS1/RSA-PSS signature
    verification, issuer/audience/subject/exp/nbf/iat/tenant-claim validation,
    claim normalization, and email/name extraction.
  - Kept request-body parsing, production SSO requirement policy, route-level
    session creation, PostgreSQL writes, and `WorkerAuthorizationError`
    ownership in `cloudflare/api-worker.ts` through caller-owned error
    factories. Extended `verify:cloudflare-api-worker` to enforce the SSO JWT
    primitive boundary and include `cloudflare/api-worker/ssoJwtPrimitives.test.ts`
    in the Worker behavior gate.
  - Verification: `cloudflare/api-worker/ssoJwtPrimitives.test.ts` passed 4/4
    with real WebCrypto RS256 signing plus JWKS verification, `npm run
    verify:cloudflare-api-worker` passed 16/16 with 10 Worker test files and
    1019/1019 tests, and `npm run typecheck`, `npm run lint`, `npm audit
    --audit-level=moderate`, and `git diff --check` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this local-safe monolith-refactor slice. Code commit: `e56417a`.

- 2026-07-02 Worker session primitive module split
  - Extracted Worker session/cookie/token primitives from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/sessionPrimitives.ts`: native session-token header,
    host-only `__Host-` web cookie extraction, Bearer fallback parsing,
    fail-closed proof sanitization through caller-owned error factories,
    database session proof issuance, session token payload parsing/hash
    generation, strict web session cookie construction, and internal proof
    request wrapping.
  - Moved shared base64url JSON decode into
    `cloudflare/api-worker/cryptoPrimitives.ts` so SSO JWT and session token
    envelopes use the same tested primitive. Kept DB-backed authorization,
    RLS/session authority reads, and `WorkerAuthorizationError` ownership in the
    Worker entrypoint. Extended `verify:cloudflare-api-worker` to enforce the
    session primitive boundary and include
    `cloudflare/api-worker/sessionPrimitives.test.ts` in the Worker behavior
    gate.
  - Verification: `cloudflare/api-worker/sessionPrimitives.test.ts` passed 4/4,
    crypto primitive tests passed 5/5, `npm run verify:cloudflare-api-worker`
    passed 15/15 with 9 Worker test files and 1015/1015 tests, and `npm run
    typecheck`, `npm run lint`, `npm audit --audit-level=moderate`, and `git
    diff --check` passed. No Cloudflare remote resource, Clerk resource, KMS
    resource, or managed PostgreSQL smoke was touched by this local-safe
    monolith-refactor slice. Code commit: `81bc61d`.

- 2026-07-02 Worker secret primitive module split
  - Extracted Worker secret/AES-GCM primitives from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/secretPrimitives.ts`: bounded secret-env
    validation, AES-GCM key derivation from configured encryption material,
    encrypted secret envelope creation, encrypted secret envelope parsing, and
    decrypt-time invalid-secret mapping through caller-owned error factories.
  - Kept HTTP/domain error ownership in the Worker entrypoint by passing
    `WorkerAuthorizationError` factories from the route-level call sites.
    Extended `verify:cloudflare-api-worker` to enforce the secret primitive
    boundary and include `cloudflare/api-worker/secretPrimitives.test.ts` in the
    Worker behavior gate.
  - Verification: `cloudflare/api-worker/secretPrimitives.test.ts` passed 3/3,
    `npm run verify:cloudflare-api-worker` passed 14/14 with 8 Worker test
    files and 1010/1010 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `a27dbfe`.

- 2026-07-02 Worker crypto primitive module split
  - Extracted Worker crypto/digest primitives from `cloudflare/api-worker.ts`
    into `cloudflare/api-worker/cryptoPrimitives.ts`: SHA-256 hex digesting,
    digest-based timing-safe token comparison, base64url byte encode/decode,
    canonical operational-record payload serialization, and operational-record
    payload digest generation.
  - Kept WorkerAuthorizationError-dependent secret validation and decrypt error
    mapping in the Worker entrypoint for now so HTTP/domain error semantics stay
    unchanged. Extended `verify:cloudflare-api-worker` to enforce the crypto
    primitive boundary and include `cloudflare/api-worker/cryptoPrimitives.test.ts`
    in the Worker behavior gate.
  - Verification: `cloudflare/api-worker/cryptoPrimitives.test.ts` passed 4/4,
    `npm run verify:cloudflare-api-worker` passed 13/13 with 7 Worker test
    files and 1007/1007 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `efb8e63`.

- 2026-07-02 Worker response primitive module split
  - Extracted Worker response/security-header primitives from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/responsePrimitives.ts`: explicit CORS allow-header
    contract, enterprise response security headers, production-only preload
    HSTS, edge trace headers, and safe JSON response construction.
  - Kept lifecycle-specific response finalization and request observation in
    the Worker entrypoint because those depend on Hono execution context and
    `ctx.waitUntil`. Extended `verify:cloudflare-api-worker` to enforce the
    response primitive boundary and include
    `cloudflare/api-worker/responsePrimitives.test.ts` in the Worker behavior
    gate.
  - Verification: `cloudflare/api-worker/responsePrimitives.test.ts` passed
    4/4, `npm run verify:cloudflare-api-worker` passed 12/12 with 6 Worker test
    files and 1003/1003 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `1383e2e`.

- 2026-07-02 Worker config primitive module split
  - Extracted Worker config/env primitives from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/configPrimitives.ts`: boolean feature flag parsing,
    bounded integer env parsing, comma-list/header normalization, session-token
    audience fail-closed validation, Worker app rate-limit store production
    enforcement, and Gemini/OpenAI text-generation provider/model defaults.
  - Kept the large `loadConfig` mapping in the Worker entrypoint so existing
    `ApiWorkerBindings` and `ApiWorkerConfig` ownership stays stable while pure
    production guard behavior becomes directly unit-tested. Extended
    `verify:cloudflare-api-worker` to enforce the config primitive boundary and
    include `cloudflare/api-worker/configPrimitives.test.ts` in the Worker
    behavior gate.
  - Verification: `cloudflare/api-worker/configPrimitives.test.ts` passed 5/5,
    `npm run verify:cloudflare-api-worker` passed 11/11 with 5 Worker test
    files and 999/999 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `7b11338`.

- 2026-07-02 Worker request primitive module split
  - Extracted Worker request primitives from `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/requestPrimitives.ts`: request id propagation,
    Hyperdrive binding detection, deterministic legacy-id UUID derivation,
    tenant header validation, path parameter regex sharing, record/string/number
    guards, ISO timestamp normalization, and string-array normalization.
  - Kept `workerPathParam` itself in the Worker entrypoint because it throws
    `WorkerAuthorizationError` for HTTP `400 invalid_path_parameter`; only the
    pure regex/primitive boundary moved. Added direct primitive tests and
    extended `verify:cloudflare-api-worker` to read the new module and run the
    new test file.
  - Verification: `cloudflare/api-worker/requestPrimitives.test.ts` passed 4/4,
    `npm run verify:cloudflare-api-worker` passed 10/10 with 4 Worker test
    files and 994/994 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `fc80ace`.

- 2026-07-02 Worker PostgreSQL transaction helper module split
  - Extracted the shared Worker PostgreSQL transaction lifecycle from
    `cloudflare/api-worker.ts` into
    `cloudflare/api-worker/postgresTransaction.ts` so future Cloudflare route
    modules can import one tested `BEGIN -> COMMIT/ROLLBACK` boundary instead
    of keeping the helper inside the monolith.
  - Added direct helper tests for standalone commit/end, standalone rollback/end,
    committed-transaction replay semantics, and connected-client serializable
    transactions. Updated `verify:cloudflare-api-worker` to read the new helper
    module and include the helper test file in its Worker behavior report.
  - Verification: `cloudflare/api-worker/postgresTransaction.test.ts` passed
    4/4, `npm run verify:cloudflare-api-worker` passed 9/9 with 3 Worker test
    files and 990/990 tests, and `npm run typecheck`, `npm run lint`, `npm
    audit --audit-level=moderate`, and `git diff --check` passed. No Cloudflare
    remote resource, Clerk resource, KMS resource, or managed PostgreSQL smoke
    was touched by this local-safe monolith-refactor slice. Code commit:
    `bee5167`.

- 2026-07-02 Worker invitation revoke auth-negative coverage
  - Added behavior tests proving `POST
    /api/enterprise/invitations/:id/revoke` rejects revoked PostgreSQL sessions
    and spoofed tenant/user/role headers before role-permission lookup,
    invitation row locks, invitation status updates, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before invitation SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker invitation revocation tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 980/980, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `5f9726c`.

- 2026-07-02 Worker student auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/students` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, classroom locks, organization-unit locks, plan-usage
    reads, active-assignment reads, student user inserts, user-role writes,
    classroom-count updates, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before student SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker student creation tests passed 12/12, full
    `cloudflare/api-worker.test.ts` passed 978/978, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `d73baa8`.

- 2026-07-02 Worker classroom auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/classrooms` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, teacher-seat locks, organization-unit locks,
    classroom persistence, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before classroom SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker classroom creation tests passed 11/11, full
    `cloudflare/api-worker.test.ts` passed 976/976, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `a8e0a86`.

- 2026-07-02 Worker teacher-seat auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/teacher-seats` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, advisory locks, organization-unit locks,
    existing-teacher locks, plan-usage reads, teacher user inserts, user-role
    writes, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before roster SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker teacher-seat creation tests passed 10/10, full
    `cloudflare/api-worker.test.ts` passed 974/974, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `b01d455`.

- 2026-07-02 Worker invitation create auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/invitations` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, advisory locks, staff upserts, user-role writes,
    invitation persistence, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before identity/invitation SQL, preserving the Clerk/session proof
    over attacker-controlled identity headers. Both negative paths roll back,
    never commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker invitation creation tests passed 10/10, full
    `cloudflare/api-worker.test.ts` passed 972/972, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `419b993`.

- 2026-07-02 Worker data export auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/data-governance/exports`
    rejects revoked PostgreSQL sessions and spoofed tenant/user/role headers
    before role-permission lookup, student/organization-unit scope reads,
    export record-count reads, export operational writes, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before privacy/export SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker data export creation tests passed 10/10, full
    `cloudflare/api-worker.test.ts` passed 970/970, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `f4cc85e`.

- 2026-07-02 Worker approval submission auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/approvals` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, policy-decision reads/writes, review/notification
    operational writes, approval operational writes, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before policy or approval SQL, preserving the Clerk/session proof
    over attacker-controlled identity headers. Both negative paths roll back,
    never commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker approval submission tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 968/968, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `fcb31e0`.

- 2026-07-02 Worker incident create auth-negative coverage
  - Added behavior tests proving `POST /api/enterprise/incidents` rejects
    revoked PostgreSQL sessions and spoofed tenant/user/role headers before
    role-permission lookup, owner lookup, organization-unit/work-order
    resolution, incident operational-record reads/writes, operational-record
    writes, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context for the lookup and still rejects the mismatched PostgreSQL session
    authority before domain SQL, preserving the Clerk/session proof over
    attacker-controlled identity headers. Both negative paths roll back, never
    commit, close the PostgreSQL client, and return `401
    enterprise_session_invalid`.
  - Verification: focused Worker incident create tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 966/966, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `e0ab003`.

- 2026-07-02 Worker launch work-order auth-negative coverage
  - Added behavior tests proving `PATCH /api/enterprise/launch-work-orders/:id`
    rejects revoked PostgreSQL sessions and spoofed tenant/user/role headers
    before role-permission lookup, launch-work-order reads/writes, operational
    record writes, or sealed audit writes.
  - The spoofed-header test proves the Worker sets the requested tenant RLS
    context and still rejects the mismatched PostgreSQL session authority before
    domain SQL, preserving the Clerk/session proof over attacker-controlled
    identity headers. Both negative paths roll back, never commit, close the
    PostgreSQL client, and return `401 enterprise_session_invalid`.
  - Verification: focused Worker launch work-order update tests passed 7/7,
    full `cloudflare/api-worker.test.ts` passed 964/964, and `npm run
    verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`,
    `npm run typecheck`, `npm run lint`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe Order 6 proof slice. Code commit: `852fe45`.

- 2026-07-02 Worker generate-resource connected transaction helper cleanup
  - Added `withWorkerConnectedPostgresTransaction` for already-connected Worker
    PostgreSQL clients and moved generate-resource initialization, model-failure
    marking, and successful completion writes off their copied
    `BEGIN -> COMMIT/ROLLBACK` lifecycle blocks without changing the single
    client connection boundary.
  - Preserved the resource-generation route's tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `resource.generate` authorization and route quota enforcement, idempotency
    claim/replay and request-hash binding, AI policy decision persistence and
    sealed `policy.decision.recorded` audit append, governance/budget
    reservation, provider credential last-used update, model execution outside
    any database transaction, failure job marking with budget release and
    idempotency completion, successful job completion with budget commit,
    generated resource persistence, sealed `resource.generated` audit append,
    protected SQL ordering, rollback-on-persistence failure behavior, and
    client close behavior while centralizing transaction plumbing.
  - Verification: focused Worker generate-resource tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The measured
    `withWorkerPostgresTransaction` usage remains 135 wrappers, the measured
    connected-client helper usage is 3, and the current measured non-helper
    Worker PostgreSQL transaction lifecycle count is 1, which is the shared
    helper's own transaction-state marker. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `b5aa5fc`.

- 2026-07-02 Worker tenant settings transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 135 Worker
    PostgreSQL wrappers by moving SSO configuration, school branding, and
    workspace mode writes off their copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks while
    preserving the existing plain transaction boundary.
  - Preserved route-local body validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage`, `branding.manage`, and `workspace.manage`
    authorization, SSO configuration row locking, branding settings
    persistence, workspace user row locking, tenant mismatch rejection,
    metadata mode projection, sealed `sso.updated`, `branding.updated`, and
    `workspace.mode.updated` audit appends, protected SQL ordering,
    rollback-on-persistence failure behavior, and client close behavior while
    centralizing transaction plumbing.
  - Verification: focused Worker settings tests passed 15/15, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 3, including the shared helper's
    own transaction-state marker and the remaining two generate-resource
    transaction phases. No Cloudflare remote resource, Clerk resource, KMS
    resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `1937ed1`.

- 2026-07-02 Worker organization unit transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 132 Worker
    PostgreSQL wrappers by moving organization-unit create/update writes off
    their copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks
    while preserving the existing plain transaction boundary.
  - Preserved route-local body validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `workspace.manage` authorization, generated organization-unit external key
    and UUID derivation, duplicate-key rejection, parent organization-unit
    resolution, admin-user authority checks, update row locking, live capacity
    usage checks, organization-unit insert/update persistence, sealed
    `organization_unit.created` and `organization_unit.updated` audit appends,
    protected SQL ordering, rollback-on-persistence failure behavior, and
    client close behavior while centralizing transaction plumbing.
  - Verification: focused Worker organization-unit tests passed 20/20, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 6. No Cloudflare remote resource,
    Clerk resource, KMS resource, or managed PostgreSQL smoke was touched by
    this local-safe refactor. Code commit: `1d65923`.

- 2026-07-02 Worker fal.ai webhook transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 130 Worker
    PostgreSQL wrappers by moving fal.ai webhook write-model processing off its
    copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block while
    preserving the existing plain transaction boundary.
  - Preserved tenant UUID resolution, PostgreSQL `app.tenant_id` RLS context,
    sanitized webhook header/payload persistence, external request/event id
    derivation, provider replay ledger insert/read behavior, replay
    early-return commit semantics through the helper callback return, AI
    generation job status updates, budget commit/release, media asset upserts,
    transactional outbox enqueueing, webhook event processed marking, protected
    SQL ordering, rollback logging, and client close behavior while
    centralizing transaction plumbing.
  - Verification: focused Worker fal.ai webhook tests passed 6/6, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 8. No Cloudflare remote resource,
    Clerk resource, KMS resource, or managed PostgreSQL smoke was touched by
    this local-safe refactor. Code commit: `cc8320f`.

- 2026-07-02 Worker risk remediation transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 129 Worker
    PostgreSQL wrappers by moving risk remediation plan writes off their copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block while
    preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, tenant profile row locking,
    launch operations policy read, risk register operational/AI-safety reads,
    active admin-notification row locking, risk selection, notification
    upserts, sealed `risk.remediation_plan.created` audit append, protected
    SQL ordering, rollback-on-notification/audit persistence failure behavior,
    and client close behavior while centralizing transaction plumbing.
  - Verification: focused Worker risk remediation tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 9. No Cloudflare remote resource,
    Clerk resource, KMS resource, or managed PostgreSQL smoke was touched by
    this local-safe refactor. Code commit: `1cf6f14`.

- 2026-07-02 Worker approval transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 128 Worker
    PostgreSQL wrappers by moving approval submission/status writes off their
    copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks while
    preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `approval.submit`/`approval.review` authorization, tenant approval policy
    read, organization-scope guard, policy decision insert, approval/review
    task/admin notification operational-record persistence, approval row
    locking, blocked-resource approval rejection, review task row locking,
    template approval status sync, sealed `policy.decision.recorded`,
    `review.task.created`, `approval.submitted`, `review.task.completed`, and
    `approval.status.updated` audit appends, protected SQL ordering,
    rollback-on-operational/audit persistence failure behavior, and client
    close behavior while centralizing transaction plumbing.
  - Verification: focused Worker approval submission/status tests passed 11/11,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 10. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this local-safe refactor. Code commit: `c38a92e`.

- 2026-07-02 Worker session policy exception transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 126 Worker
    PostgreSQL wrappers by moving session policy exception approval/status
    writes off their copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, session row locking, active-session
    guard, duplicate active approval rejection, approval/status row locking,
    already-reviewed rejection, session policy exception approval, review task,
    and admin notification operational-record persistence, sealed
    `review.task.created`, `session.policy_exception.requested`,
    `review.task.completed`, and `session.policy_exception.reviewed` audit
    appends, protected SQL ordering, rollback-on-operational/audit persistence
    failure behavior, and client close behavior while centralizing transaction
    plumbing.
  - Verification: focused Worker session policy exception tests passed 10/10,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 12. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this local-safe refactor. Code commit: `c8259a1`.

- 2026-07-02 Worker curriculum standard transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 124 Worker
    PostgreSQL wrappers by moving curriculum standard create/update writes off
    their copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks
    while preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `curriculum.manage` authorization, create/update duplicate-code checks,
    update row locking, standard authority guard, curriculum standard
    operational record persistence, sealed `curriculum.standard.created` and
    `curriculum.standard.updated` audit appends, protected SQL ordering,
    rollback-on-operational-persistence failure behavior, and client close
    behavior while centralizing transaction plumbing.
  - Verification: focused Worker curriculum standard tests passed 16/16, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit --audit-level=moderate`,
    and `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 14. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this local-safe refactor. Code commit: `791dd77`.

- 2026-07-02 Worker district launch unit action transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 122 Worker
    PostgreSQL wrappers by moving district launch unit actions off their copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block while
    preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, organization-unit row locking,
    archived/scope denial rollback behavior, optional organization-unit status
    update, launch work-order persistence, optional admin notification
    persistence, sealed `district_launch.unit_action` and
    `launch.work_order.created` audit appends, protected SQL ordering,
    rollback-on-operational-persistence failure behavior, and client close
    behavior while centralizing transaction plumbing.
  - Verification: focused Worker district launch unit action tests passed 4/4,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 16. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `a4ab6da`.

- 2026-07-02 Worker tenant launch sign-off transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 121 Worker
    PostgreSQL wrappers by moving tenant launch sign-off off its copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block while
    preserving the existing plain transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, tenant profile row locking, launch
    readiness/evidence reads, already-signed-off no-op commit behavior,
    blocked/warning/critical-risk pre-persistence rejection rollback behavior,
    customer success handoff row locking, adoption lifecycle persistence,
    sealed `tenant.launch.signed_off` audit append, protected SQL ordering,
    rollback-on-sign-off-audit-persistence failure behavior, and client close
    behavior while centralizing transaction plumbing.
  - Verification: focused Worker tenant launch sign-off tests passed 4/4,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 17. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `af9d71f`.

- 2026-07-02 Worker tenant launch activation transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 120 Worker
    PostgreSQL wrappers by moving tenant launch activation off its copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block while
    preserving the existing plain transaction boundary.
  - Converted `commitTenantLaunchGateAuditAndReject` from an inline `COMMIT`
    helper to the existing `WorkerPostgresCommittedTransactionError` contract
    so the shared helper performs the single commit after sealed blocked-gate
    audit persistence and then surfaces the original 409 authorization error.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, tenant profile row locking,
    launch readiness/evidence reads, blocked/warning/critical-risk gate audit
    persistence, active-tenant no-op commit behavior, tenant activation
    update, sealed `tenant.launch.activated` audit append, protected SQL
    ordering, rollback-on-activation-persistence failure behavior, and client
    close behavior while centralizing transaction plumbing.
  - Verification: focused Worker tenant launch activation tests passed 3/3,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 18. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `50fe5f5`.

- 2026-07-02 Worker renewal readiness transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 119 Worker
    PostgreSQL wrappers by moving renewal readiness hardening off its copied
    `connect -> BEGIN ISOLATION LEVEL SERIALIZABLE -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing serializable transaction
    boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, adoption readiness chaining,
    renewal work-order completion, renewal customer-success milestone
    completion, tenant-health review, renewal report export creation, renewal
    evidence hydration, procurement/trust evidence reads, sealed adoption,
    launch work-order, success milestone, tenant health, report export, and
    renewal readiness audit appends, protected SQL ordering,
    rollback-on-report-export-persistence failure behavior, and client close
    behavior while centralizing transaction plumbing.
  - Verification: focused Worker renewal readiness tests passed 3/3, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 19. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `ce3f577`.

- 2026-07-02 Worker adoption readiness transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 118 Worker
    PostgreSQL wrappers by moving adoption readiness hardening off its copied
    `connect -> BEGIN ISOLATION LEVEL SERIALIZABLE -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing serializable transaction
    boundary.
  - Reused the existing `hardenAdoptionReadinessInTransaction` domain helper so
    the route keeps a single implementation of launch approval chaining,
    customer-success milestone completion, assignment publication, optional LMS
    readiness, adoption audit persistence, launch evidence reads, and
    procurement/trust evidence reads.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, sealed adoption and downstream
    audit appends, protected SQL ordering, rollback-on-assignment-persistence
    failure behavior, and client close behavior while centralizing transaction
    plumbing.
  - Verification: focused Worker adoption readiness tests passed 3/3, full
    `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 20. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `c48be21`.

- 2026-07-02 Worker launch readiness transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 117 Worker
    PostgreSQL wrappers by moving launch readiness hardening off its copied
    `connect -> BEGIN ISOLATION LEVEL SERIALIZABLE -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing serializable transaction
    boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, owner-scope launch readiness
    authority, launch readiness checklist row locking, checklist completion,
    approval/review-task completion, billing activation, procurement/trust
    evidence reads, sealed `implementation.step.updated`,
    `review.task.completed`, `approval.status.updated`,
    `billing.plan.updated`, and `launch.readiness.hardened` audit appends,
    protected SQL ordering, rollback-on-persistence failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - Reused the existing focused rollback coverage for launch readiness
    hardening, which already proves `ROLLBACK`, no `COMMIT`, single client
    creation, and client close when checklist operational persistence fails
    after the transaction starts.
  - Verification: focused Worker launch readiness hardening tests passed 4/4,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 21. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `9748635`.

- 2026-07-02 Worker launch approval transaction helper expansion
  - Extended measured `withWorkerPostgresTransaction` usage to 116 Worker
    PostgreSQL wrappers by moving launch approval hardening off its copied
    `connect -> BEGIN ISOLATION LEVEL SERIALIZABLE -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing serializable transaction
    boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, launch approval transaction-domain
    orchestration, launch readiness checklist persistence, approval/review task
    completion, billing activation, tenant launch activation, owner sign-off,
    launch evidence reads, procurement/trust evidence reads, sealed audit
    appends, protected SQL ordering, rollback-on-persistence failure behavior,
    and client close behavior while centralizing only transaction plumbing.
  - Reused the existing focused rollback coverage for launch approval
    hardening, which already proves `ROLLBACK`, no `COMMIT`, single client
    creation, and client close when persistence fails after launch approval
    writes begin.
  - Verification: focused Worker launch approval hardening tests passed 3/3,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 22. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `ad687e0`.

- 2026-07-02 Worker launch approval work-order transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 115
    verifier-enforced Worker PostgreSQL wrappers by moving launch approval
    work-order creation off its copied `connect -> BEGIN -> COMMIT/ROLLBACK ->
    end` lifecycle block while preserving the existing plain `BEGIN`
    transaction boundary, including the no-new-requirements early return path.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, owner-scope launch work-order
    authority, launch evidence/readiness/audit integrity/AI safety reads,
    launch work-order `FOR UPDATE` lock, organization-unit resolution,
    launch work-order/admin notification operational-record payload digest
    validation, response launch evidence packet/queue assembly, sealed
    `launch.approval_work_orders.created` and `launch.work_order.created`
    audit appends, protected SQL ordering, rollback-on-operational/audit
    failure behavior, and client close behavior while centralizing only
    transaction plumbing.
  - Added focused audit-insert failure coverage so rollback is proven after the
    launch approval work-order operational writes succeed but the sealed audit
    append fails.
  - `verify:cloudflare-api-worker` now requires all 115 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including launch approval work-order creation.
  - Verification: focused Worker launch approval work-order tests passed 5/5,
    full `cloudflare/api-worker.test.ts` passed 962/962, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 23. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `d96b4de`.

- 2026-07-02 Worker policy readiness transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 114
    verifier-enforced Worker PostgreSQL wrappers by moving policy readiness
    hardening off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, owner-scope launch work-order authority,
    policy violation/work-order `FOR UPDATE` locks, organization-unit
    resolution, launch work-order/admin notification/policy violation
    operational-record payload digest validation, procurement/trust evidence
    reads, sealed `policy.violation.work_orders.created`,
    `launch.work_order.created`, `launch.work_order.updated`, and
    `policy.violation.resolved` audit appends, protected SQL ordering,
    rollback-on-operational/audit failure behavior, and client close behavior
    while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage so rollback is proven after the
    policy readiness operational writes succeed but the sealed audit append
    fails.
  - `verify:cloudflare-api-worker` now requires all 114 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including policy readiness hardening.
  - Verification: focused Worker policy readiness tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 961/961, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 24. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `31bacb8`.

- 2026-07-02 Worker policy compliance transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 113
    verifier-enforced Worker PostgreSQL wrappers by moving compliance policy
    rule updates, policy violation work-order creation, and policy violation
    status updates off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, compliance policy and policy violation
    `FOR UPDATE` locks, organization-unit scope validation, work-order
    organization-unit UUID resolution, operational-record payload digest
    validation, launch work-order and admin notification persistence, sealed
    `policy.rule.updated`, `policy.violation.resolved`,
    `policy.violation.acknowledged`, `policy.violation.work_orders.created`,
    and `launch.work_order.created` audit appends, protected SQL ordering,
    rollback-on-operational/audit failure behavior, and client close behavior
    while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for all three routes so
    rollback is proven after the operational write succeeds but sealed audit
    append fails.
  - `verify:cloudflare-api-worker` now requires all 113 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including compliance policy and policy violation write paths.
  - Verification: focused Worker compliance/policy tests passed 28/28, full
    `cloudflare/api-worker.test.ts` passed 960/960, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 25. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `cb93b31`.

- 2026-07-02 Worker customer success transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 110
    verifier-enforced Worker PostgreSQL wrappers by moving tenant health review
    and customer success milestone updates off copied `connect -> BEGIN ->
    COMMIT/ROLLBACK -> end` lifecycle blocks while preserving the existing
    plain `BEGIN` transaction boundary.
  - Preserved route-local boundary validation, tenant-header boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, tenant health and customer success
    plan `FOR UPDATE` locks, operational-record payload digest validation,
    admin notification persistence, sealed `tenant.health.reviewed` and
    `success.milestone.updated` audit appends, protected SQL ordering,
    rollback-on-operational/audit failure behavior, and client close behavior
    while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for both tenant health review
    and customer success milestone updates so rollback is proven after the
    operational write succeeds but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 110 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including tenant health review and customer success milestone updates.
  - Verification: focused Worker tenant health/customer success tests passed
    18/18, full `cloudflare/api-worker.test.ts` passed 957/957, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 28. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `2717609`.

- 2026-07-02 Worker SSO readiness hardening transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 108
    verifier-enforced Worker PostgreSQL wrappers by moving SSO readiness
    hardening off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, tenant-header boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, SSO configuration `FOR UPDATE` lock, organization-unit
    resolution, existing claim-mapping evaluation read, tenant SSO settings
    update, generated claim-mapping operational-record payload digest
    validation, sealed `sso.updated` and `sso.claim_mapping.upserted` audit
    appends, readiness summary reads, protected SQL ordering,
    rollback-on-operational/audit/readback failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - Added focused claim-mapping operational persistence failure coverage so
    rollback is proven before the sealed SSO hardening audit appends are
    attempted. Existing audit-insert failure coverage still proves rollback
    after SSO/mapping writes succeed but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 108 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including SSO readiness hardening.
  - Verification: focused Worker SSO readiness hardening tests passed 5/5,
    full `cloudflare/api-worker.test.ts` passed 955/955, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 30. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `25ac455`.

- 2026-07-02 Worker SSO claim mapping transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 107
    verifier-enforced Worker PostgreSQL wrappers by moving SSO claim mapping
    upsert off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, tenant-header boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, existing claim-mapping evaluation read, organization-unit
    resolution, operational-record payload digest validation, sealed
    `sso.claim_mapping.upserted` audit append, protected SQL ordering,
    rollback-on-operational/audit-persistence failure behavior, and client
    close behavior while centralizing only transaction plumbing.
  - Added focused operational-record failure coverage so rollback is proven
    before the sealed audit append is attempted when SSO claim mapping
    operational persistence fails. Existing audit-insert failure coverage still
    proves rollback after the operational record write succeeds but sealed audit
    append fails.
  - `verify:cloudflare-api-worker` now requires all 107 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including SSO claim mapping upsert.
  - Verification: focused Worker SSO claim mapping tests passed 6/6, full
    `cloudflare/api-worker.test.ts` passed 954/954, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `npm audit`, and `git diff
    --check` passed. The current measured non-helper Worker PostgreSQL
    transaction lifecycle count is 31. No Cloudflare remote resource, Clerk
    resource, KMS resource, or managed PostgreSQL smoke was touched by this
    local-safe refactor. Code commit: `4a40c74`.

- 2026-07-02 Worker SSO session transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 106
    verifier-enforced Worker PostgreSQL wrappers by moving SSO session creation
    off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle block
    while preserving the existing plain `BEGIN` transaction boundary.
  - Reused the helper's committed-domain-error sentinel so blocked SSO paths
    (`sso_provider_not_connected`, `sso_claim_mapping_denied`, and
    `sso_staff_deprovisioned`) still append sealed `session.blocked` audit
    evidence, `COMMIT`, close the client, and return the expected
    409/403/409 domain error instead of rolling back.
  - Preserved route-local JWT/body resolution, tenant-header boundary, email
    advisory lock, tenant profile row lock, SSO connection and email-domain
    checks, claim-mapping evaluation, deprovisioned-staff guard,
    organization-unit resolution, plan usage seat authority, staff upsert, role
    replacement, session token hash authority, session insert persistence
    checks, sealed `session.created` and `sso.claims.evaluated` audit appends,
    protected SQL ordering, rollback-on-write/audit-persistence failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - Added focused audit-insert failure coverage for `session.created` and
    `sso.claims.evaluated` audit persistence so rollback is proven after the
    staff upsert, role replacement, and session insert have succeeded but
    sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 106 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including SSO session creation.
  - Verification: focused Worker SSO session tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 953/953, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 32. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `8cea891`.

- 2026-07-02 Worker invitation acceptance transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 105
    verifier-enforced Worker PostgreSQL wrappers by moving invitation
    acceptance off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing plain `BEGIN` transaction
    boundary.
  - Added an explicit committed-domain-error sentinel to the shared helper so
    invitation expiry can persist the `enterprise_invitation_expire_update`,
    `COMMIT`, close the client, and still return the expected
    `invitation_expired` 409 without being converted into rollback behavior.
  - Preserved route-local body validation, tenant-header boundary, invitation
    `FOR UPDATE` lock, pending/temporal/code checks, email advisory lock,
    tenant email-domain/SSO enforcement checks, staff and organization-unit row
    locks, staff upsert, role replacement, session token hash authority,
    session insert persistence checks, invitation accepted persistence checks,
    sealed `session.created` and `invitation.accepted` audit appends, protected
    SQL ordering, rollback-on-write/audit-persistence failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for invitation-acceptance
    `session.created` and `invitation.accepted` audit persistence so rollback
    is proven after staff/session/invitation writes have succeeded but sealed
    audit append fails.
  - `verify:cloudflare-api-worker` now requires all 105 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including invitation acceptance.
  - Verification: focused Worker invitation acceptance tests passed 6/6, full
    `cloudflare/api-worker.test.ts` passed 951/951, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 33. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `a408ae1`.

- 2026-07-02 Worker user deprovision transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 104
    verifier-enforced Worker PostgreSQL wrappers by moving enterprise user
    deprovisioning off its copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle block while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local path/body validation, rate-limit boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, Worker app rate-limit enforcement, target
    user `FOR UPDATE` lock, self-deprovision guard, assignment/session impact
    reads, user status update persistence checks, session revoke persistence
    checks, deprovision notification operational-record digest validation,
    sealed `teacher.deprovisioned`/`student.deprovisioned` and
    `session.revoked` audit appends, protected SQL ordering,
    rollback-on-write/audit-persistence failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for user deprovision and
    revoked-session audit persistence so rollback is proven after the user
    update, session revoke, and operational notification write have succeeded
    but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 104 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including enterprise user deprovisioning.
  - Verification: focused Worker user deprovision tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 949/949, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 34. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `df81b67`.

- 2026-07-02 Worker RBAC transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 103
    verifier-enforced Worker PostgreSQL wrappers by moving RBAC user-role and
    role-permission writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK ->
    end` lifecycle blocks while preserving the existing plain `BEGIN`
    transaction boundary.
  - Preserved route-local body/path validation, rate-limit boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, Worker app rate-limit enforcement,
    staff account and role-permission `FOR UPDATE` locks, tenant-owner role
    removal guard, locked owner/role-permission guard, user-role delete/insert
    persistence checks, role-permission operational-record digest validation,
    sealed `rbac.user_roles.updated` and `rbac.role_permissions.updated` audit
    appends, protected SQL ordering, rollback-on-write/audit-persistence
    failure behavior, and client close behavior while centralizing only
    transaction plumbing.
  - Added focused audit-insert failure coverage for user-role and
    role-permission updates so rollback is proven when the RBAC write succeeds
    but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 103 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including RBAC user-role and role-permission updates.
  - Verification: focused Worker RBAC role tests passed 12/12, full
    `cloudflare/api-worker.test.ts` passed 947/947, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 35. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `4a8c057`.

- 2026-07-02 Worker access review transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 101
    verifier-enforced Worker PostgreSQL wrappers by moving access review
    creation, completion, and readiness hardening writes off copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks while
    preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, Worker app rate-limit enforcement, access review candidate
    and completion `FOR UPDATE` locks, privileged-role/session/user/invitation
    evidence reads, create/complete persistence assertions, sealed
    `access.review.created` and `access.review.completed` audit appends,
    policy-readiness evidence reads, protected SQL ordering, rollback-on-write,
    rollback-on-audit-persistence-failure, rollback-on-evidence-read-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - Added focused audit-insert failure coverage for access review creation and
    completion so rollback is proven when the access review insert/update
    succeeds but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 101 helper-covered
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including access review creation, completion, and readiness hardening.
  - Verification: focused Worker access review tests passed 15/15, full
    `cloudflare/api-worker.test.ts` passed 945/945, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 37. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `86ac6a2`.

- 2026-07-02 Worker invitation revocation transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 98
    verifier-enforced Worker PostgreSQL wrappers by moving invitation revocation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local path/body validation, rate-limit boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `security.manage` authorization, Worker app rate-limit enforcement,
    invitation `FOR UPDATE` row lock, revocability gate, metadata secret-field
    validation, invitation status update, sealed `invitation.revoked` audit
    append, protected SQL ordering, rollback-on-update/audit-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - Added focused audit-insert failure coverage for invitation revocation so
    rollback is proven when the invitation update succeeds but sealed audit
    append fails.
  - `verify:cloudflare-api-worker` now requires all 98 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including invitation revocation.
  - Verification: focused Worker invitation revocation tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 943/943, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 40. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `0b91717`.

- 2026-07-02 Worker student transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 97
    verifier-enforced Worker PostgreSQL wrappers by moving student creation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, Worker app rate-limit enforcement, classroom `FOR UPDATE`
    lock, organization-unit `FOR UPDATE` lock, organization/classroom scope
    validation, live plan-usage student-capacity check, active-assignment
    count read, student user insert, role insert, classroom student-count
    update, sealed `student.created` audit append, protected SQL ordering,
    rollback-on-account/audit-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for student creation so
    rollback is proven when student user, role, and classroom-count persistence
    succeeds but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 97 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including student creation.
  - Verification: focused Worker student creation tests passed 10/10, full
    `cloudflare/api-worker.test.ts` passed 942/942, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 41. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `db97505`.

- 2026-07-02 Worker classroom transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 96
    verifier-enforced Worker PostgreSQL wrappers by moving classroom creation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, Worker app rate-limit enforcement, teacher-seat `FOR
    UPDATE` lock, organization-unit `FOR UPDATE` lock, teacher scope
    validation, classroom persistence, sealed `classroom.created` audit append,
    protected SQL ordering, rollback-on-classroom/audit-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - Added focused audit-insert failure coverage for classroom creation so
    rollback is proven when classroom persistence succeeds but sealed audit
    append fails.
  - `verify:cloudflare-api-worker` now requires all 96 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including classroom creation.
  - Verification: focused Worker classroom creation tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 941/941, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 42. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `25ff7f5`.

- 2026-07-02 Worker teacher-seat transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 95
    verifier-enforced Worker PostgreSQL wrappers by moving teacher-seat
    creation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, Worker app rate-limit enforcement, advisory email lock,
    organization-unit `FOR UPDATE` lock, existing-teacher email `FOR UPDATE`
    lock, plan-usage seat capacity checks, teacher user insert, role insert,
    sealed `teacher.invited` audit append, protected SQL ordering,
    rollback-on-staff/audit-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for teacher-seat creation so
    rollback is proven when teacher user and role persistence succeeds but
    sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 95 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including teacher-seat creation.
  - Verification: focused Worker teacher-seat creation tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 940/940, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 43. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `a03ab43`.

- 2026-07-02 Worker invitation creation transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 94
    verifier-enforced Worker PostgreSQL wrappers by moving invitation creation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, Worker app rate-limit enforcement, advisory email lock,
    tenant-profile email-domain guard, organization-unit `FOR UPDATE` lock,
    pending-invitation and existing-staff `FOR UPDATE` locks, plan-usage seat
    capacity checks, staff upsert, role replacement, invitation persistence,
    sealed `invitation.created` audit append, protected SQL ordering,
    rollback-on-invitation/audit-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for invitation creation so
    rollback is proven when staff, role, and invitation persistence succeeds
    but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 94 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including invitation creation.
  - Verification: focused Worker invitation creation tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 939/939, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 44. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `ad27bdf`.

- 2026-07-02 Worker data-governance readiness transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 93
    verifier-enforced Worker PostgreSQL wrappers by moving data-governance
    readiness hardening writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK
    -> end` lifecycle blocks while preserving the existing `BEGIN ISOLATION
    LEVEL SERIALIZABLE` transaction boundary through the helper
    `beginStatement` option.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `data.manage`
    authorization, Worker app rate-limit enforcement, open data-subject request
    `FOR UPDATE` locking, status transition projection, operational
    `data_subject_request` persistence with payload digest, sealed hardening
    `data.subject_request.updated` audit appends, in-transaction readiness
    evidence hydration, protected SQL ordering,
    rollback-on-operational/audit/evidence-persistence-failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for data-governance readiness
    hardening so rollback is proven when the operational DSR update succeeds
    but sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 93 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including data-governance readiness hardening.
  - Verification: focused Worker data-governance hardening tests passed 7/7,
    full `cloudflare/api-worker.test.ts` passed 938/938, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 45. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `2254251`.

- 2026-07-02 Worker data subject request status transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 92
    verifier-enforced Worker PostgreSQL wrappers by moving data subject request
    status writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body/path validation, rate-limit boundary, session
    proof extraction, PostgreSQL `app.tenant_id` RLS context, `data.manage`
    authorization, Worker app rate-limit enforcement, subject-request
    operational-record `FOR UPDATE` locking, status transition projection,
    operational `data_subject_request` persistence with payload digest, sealed
    `data.subject_request.updated` audit append, protected SQL ordering,
    rollback-on-operational/audit-persistence-failure behavior, and client
    close behavior while centralizing only transaction plumbing.
  - Added focused audit-insert failure coverage for data subject request status
    updates so rollback is proven when the operational update succeeds but
    sealed audit append fails.
  - `verify:cloudflare-api-worker` now requires all 92 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including data subject request status updates.
  - Verification: focused Worker data subject request tests passed 15/15, full
    `cloudflare/api-worker.test.ts` passed 937/937, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 46. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `e0da848`.

- 2026-07-02 Worker data subject request create transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 91
    verifier-enforced Worker PostgreSQL wrappers by moving data subject request
    creation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `data.manage`
    authorization, Worker app rate-limit enforcement, active student user
    `FOR UPDATE` locking, persisted student-role authority checks,
    operational `data_subject_request` persistence with payload digest, sealed
    `data.subject_request.created` audit append, protected SQL ordering,
    rollback-on-operational/audit-persistence-failure behavior, and client
    close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 91 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including data subject request creation.
  - Verification: focused Worker data subject request creation tests passed
    8/8, broader Worker data subject request tests passed 14/14, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 47. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `5564251`.

- 2026-07-02 Worker data retention transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 90
    verifier-enforced Worker PostgreSQL wrappers by moving data retention run
    creation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `data.manage`
    authorization, Worker app rate-limit enforcement, tenant security policy
    `FOR UPDATE` locking, live cutoff summary reads, legal-hold cleanup
    suppression, supported retention cleanup mutation ordering, operational
    `data_retention_run` persistence with payload digest, sealed
    `data.retention.run` audit append, protected SQL ordering,
    rollback-on-cleanup/operational/audit-persistence-failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 90 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including data retention runs.
  - Verification: focused Worker data retention tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 48. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `5f12d23`.

- 2026-07-02 Worker report export transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 89
    verifier-enforced Worker PostgreSQL wrappers by moving report export
    creation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `reports.export`
    authorization, Worker app rate-limit enforcement, bounded report period
    derivation, live report metrics reads, operational `report_export`
    persistence with payload digest, sealed `report.export.completed` and
    `report.export.requested` audit appends, protected SQL ordering,
    rollback-on-operational/audit-persistence-failure behavior, and client
    close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 89 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including report export creation.
  - Verification: focused Worker report export tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 49. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `f4d1557`.

- 2026-07-02 Worker data export transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 88
    verifier-enforced Worker PostgreSQL wrappers by moving data export creation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the existing plain `BEGIN` transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `data.manage`
    authorization, Worker app rate-limit enforcement, student and organization
    unit scope-reference checks, live record-count reads, operational
    `data_export` persistence with payload digest, sealed
    `data.export.completed` and `data.export.requested` audit appends,
    protected SQL ordering, rollback-on-operational/audit-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 88 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including data export creation.
  - Verification: focused Worker data export tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 50. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `2cd758c`.

- 2026-07-02 Worker implementation checklist transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 87
    verifier-enforced Worker PostgreSQL wrappers by moving implementation
    checklist status writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK ->
    end` lifecycle blocks while preserving the existing plain `BEGIN`
    transaction boundary.
  - Preserved route-local body validation, path validation, rate-limit
    boundary, session proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `implementation.manage` authorization, implementation checklist row
    locking, missing-item rejection, status/blocker-note transition
    projection, operational `implementation_checklist_item` persistence with
    payload digest, sealed `implementation.step.updated` audit append,
    protected SQL ordering, rollback-on-operational-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 87 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including implementation checklist status writes.
  - Verification: focused Worker implementation checklist tests passed 5/5,
    full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 51. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `93b4715`.

- 2026-07-02 Worker admin notification transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 86
    verifier-enforced Worker PostgreSQL wrappers by moving admin notification
    status writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the existing plain `BEGIN` transaction
    boundary.
  - Preserved route-local body validation, path validation, rate-limit
    boundary, session proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `roster.manage` authorization, admin notification row locking,
    missing-notification rejection, status transition projection, operational
    `admin_notification` persistence with payload digest, sealed
    `admin.notification.updated` audit append, protected SQL ordering,
    rollback-on-operational-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 86 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including admin notification status writes.
  - Verification: focused Worker admin notification status tests passed 4/4,
    broader Worker admin notification tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 52. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `e561f7e`.

- 2026-07-02 Worker roster import transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 85
    verifier-enforced Worker PostgreSQL wrappers by moving direct roster import
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the serializable transaction boundary and
    idempotent replay commit semantics.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, direct import payload hashing, idempotency-key row lock,
    payload-hash conflict guard, sealed `roster.import.idempotent_replay`
    audit append, organization-unit/staff/classroom/student/assignment reads,
    plan usage authority, direct import job projection, teacher/classroom/
    student entity writes, role persistence checks, classroom count updates,
    operational `roster_import_run`, `roster_import_issue`, and
    `admin_notification` records, sealed `roster.import.*` audit append,
    secret-field assertions in entity write helpers, protected SQL ordering,
    rollback-on-operational-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 85 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including direct roster import writes.
  - Verification: focused Worker roster import tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 53. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `50b2b3a`.

- 2026-07-02 Worker IdP directory event retry transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 84
    verifier-enforced Worker PostgreSQL wrappers by moving IdP directory event
    retry writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the serializable transaction boundary.
  - Preserved route-local path validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, IdP directory event row locking, completed-event rejection,
    IdP directory sync job row locking, missing/paused-job guards,
    processing-event persistence, retry audit append when attempts increase,
    in-transaction directory sync execution, updated `idp_directory_sync_job`
    persistence, finalized event persistence including dead-letter outcomes,
    protected SQL ordering, rollback-on-operational-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 84 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including IdP directory event retry writes.
  - Verification: focused Worker IdP directory event retry tests passed 2/2,
    broader Worker IdP directory event tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 54. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `a7e68f2`.

- 2026-07-02 Worker IdP directory webhook transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 83
    verifier-enforced Worker PostgreSQL wrappers by moving IdP directory
    webhook writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the serializable transaction boundary
    and replay early-return commit semantics.
  - Preserved route-local tenant-header requirement, signed webhook input
    validation, encryption-key fail-closed guard before PostgreSQL opens,
    PostgreSQL `app.tenant_id` RLS context, IdP directory sync job row locking,
    missing/paused/webhook-not-configured guards, encrypted webhook-secret
    read, signature verification before side effects, replay-key derivation,
    replay row lock, replayed run lookup, sealed
    `idp.directory_event.replay_ignored` audit append, queued/processing/
    finalized `idp_directory_event` operational records, in-transaction
    directory sync execution, updated `idp_directory_sync_job` persistence,
    sealed `idp.directory_event.queued` and
    `idp.directory_sync.webhook_received` audit appends, protected SQL
    ordering, rollback-on-operational-persistence-failure behavior, and client
    close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 83 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including IdP directory webhook writes.
  - Verification: focused Worker IdP directory webhook tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 55. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `11f3b56`.

- 2026-07-02 Worker IdP directory sync job run transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 82
    verifier-enforced Worker PostgreSQL wrappers by moving IdP directory sync
    job run writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the serializable transaction boundary.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, IdP directory sync job row locking, missing/paused/no-user
    guards, manual trigger projection, queued/processing/finalized
    `idp_directory_event` operational records, in-transaction directory sync
    execution, updated `idp_directory_sync_job` persistence, sealed
    `idp.directory_event.queued` and downstream sync audit appends,
    protected SQL ordering, rollback-on-operational-persistence-failure
    behavior, and client close behavior while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 82 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including IdP directory sync job run writes.
  - Verification: focused Worker IdP directory sync job run tests passed 4/4,
    full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 56. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `c44d973`.

- 2026-07-02 Worker roster sync run transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 81
    verifier-enforced Worker PostgreSQL wrappers by moving roster sync job run
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks while preserving the serializable transaction boundary.
  - Preserved route-local path validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, roster sync job row locking, paused/missing-job guards, plan
    usage authority, organization-unit/staff/classroom/student/assignment reads,
    teacher/classroom/student entity writes, role persistence checks,
    classroom count update, operational records for `roster_import_run`,
    `roster_sync_run`, `roster_sync_job`, roster issue queue items and admin
    notification, sealed `roster.import.*` and `roster.sync.run` audit appends,
    secret-field assertions, protected SQL ordering,
    rollback-on-operational-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 81 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including roster sync job run writes.
  - Verification: focused Worker roster sync job run tests passed 11/11, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 57. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `fc6869a`.

- 2026-07-02 Worker roster sync job transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 80
    verifier-enforced Worker PostgreSQL wrappers by moving roster sync job
    upsert/schedule writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK ->
    end` lifecycle blocks.
  - Preserved route-local body validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `roster.manage`
    authorization, optional existing job row locking, missing-job rejection,
    roster sync job projection, operational `roster_sync_job` upsert, sealed
    `roster.sync.scheduled` audit append, secret-field assertions, protected
    SQL ordering, rollback-on-operational-persistence-failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 80 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including roster sync job upsert writes.
  - Verification: focused Worker roster sync job upsert tests passed 5/5,
    broad Worker roster sync job tests passed 11/11, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 58. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `cf18684`.

- 2026-07-02 Worker roster import issue transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 79
    verifier-enforced Worker PostgreSQL wrappers by moving roster import issue
    status writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local path and body validation, rate-limit boundary,
    session proof extraction, PostgreSQL `app.tenant_id` RLS context,
    `roster.manage` authorization, roster import issue row locking,
    missing-issue rejection, status transition projection, operational
    `roster_import_issue` upsert, sealed `roster.import_issue.updated` audit
    append, secret-field assertions, protected SQL ordering,
    rollback-on-operational-persistence-failure behavior, and client close
    behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 79 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including roster import issue status writes.
  - Verification: focused Worker roster import issue tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 59. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `8f9f104`.

- 2026-07-02 Worker session revoke transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 78
    verifier-enforced Worker PostgreSQL wrappers by moving session revocation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local path validation, rate-limit boundary, session proof
    extraction, PostgreSQL `app.tenant_id` RLS context, `security.manage`
    authorization, active session row lookup, non-active session rejection,
    secret-field assertions for revoke metadata, session revoke update,
    post-update revoked-state verification, sealed `session.revoked` audit
    append, protected SQL ordering, rollback-on-audit-failure behavior, and
    client close behavior while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 78 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including session revocation writes.
  - Verification: expanded Worker session revoke/revocation focused tests
    passed 18/18, full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`, `npm run
    lint`, `npm run verify:enterprise-route-auth`, and `git diff --check`
    passed. The current measured non-helper Worker PostgreSQL transaction
    lifecycle count is 60. No Cloudflare remote resource, Clerk resource, KMS
    resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `d55d7e4`.

- 2026-07-02 Worker LMS readiness transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 77
    verifier-enforced Worker PostgreSQL wrappers by moving LMS readiness
    hardening writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks while preserving the serializable transaction boundary.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `implementation.manage`
    authorization, launch-work-order management scope guard, conditional
    `assignment.lms_sync` authorization, LMS integration lookup and
    connected-state guard, retryable sync run selection and row locking,
    assignment/classroom row locking, teacher/classroom scope checks, tenant
    security policy read, assignment LMS state persistence, retry and sync
    `lms_sync_run` operational record persistence, LMS checklist completion,
    readiness evidence packet reads, sealed audit append, secret-field
    assertions, and protected SQL ordering while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 77 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including LMS readiness hardening writes.
  - Verification: focused Worker LMS readiness tests passed 4/4, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 61. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `68175bd`.

- 2026-07-02 Worker LMS sync retry transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 76
    verifier-enforced Worker PostgreSQL wrappers by moving LMS sync retry
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `assignment.lms_sync`
    authorization, retry run row locking, operational payload digest
    validation, retryability guards, assignment/classroom row locking,
    teacher/classroom scope checks, LMS integration lookup and connected-state
    guard, tenant security policy read, assignment LMS state persistence,
    retried `lms_sync_run` operational record persistence, dual sealed audit
    append, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 76 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including LMS sync retry writes.
  - Verification: focused Worker LMS sync retry tests passed 5/5, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 62. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `97cca29`.

- 2026-07-02 Worker assignment LMS sync transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 75
    verifier-enforced Worker PostgreSQL wrappers by moving assignment LMS sync
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `assignment.lms_sync`
    authorization, assignment/classroom row locking, teacher/classroom scope
    checks, LMS integration lookup and connected-state guard, tenant security
    policy read, assignment LMS state persistence, `lms_sync_run`
    operational record persistence, sealed audit append, secret-field
    assertions, and protected SQL ordering while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 75 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment LMS sync writes.
  - Verification: focused Worker assignment LMS sync tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 63. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `9c3890c`.

- 2026-07-02 Worker assignment delivery transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 74
    verifier-enforced Worker PostgreSQL wrappers by moving assignment delivery
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `assignment.create`
    authorization, assignment/classroom row locking, teacher/classroom scope
    checks, tenant security policy and LMS integration reads, delivery policy
    decision persistence, readiness/action guards, assignment delivery
    persistence, sealed audit append, secret-field assertions, and protected
    SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 74 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment delivery writes.
  - Verification: focused Worker assignment delivery tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 64. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `0a52c3b`.

- 2026-07-02 Worker assignment submission review transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 73
    verifier-enforced Worker PostgreSQL wrappers by moving assignment
    submission review writes off copied `connect -> BEGIN ->
    COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `assignment.review`
    authorization, submission/assignment row locking, teacher/classroom scope
    checks, submission relationship validation, rubric score validation,
    review feedback persistence, assignment summary/settings persistence,
    sealed audit append, secret-field assertions, and protected SQL ordering
    while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 73 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment submission review writes.
  - Verification: focused Worker assignment submission review tests passed
    6/6, full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 65. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `d464e32`.

- 2026-07-02 Worker assignment submission transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 72
    verifier-enforced Worker PostgreSQL wrappers by moving assignment
    submission writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local request validation, session proof extraction,
    PostgreSQL `app.tenant_id` RLS context, `student.access` authorization,
    assignment and student row locking, submitter/student ownership guard,
    open-submission checks, policy decision persistence, submission upsert,
    assignment summary/settings persistence, sealed audit append,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 72 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment submission writes.
  - Verification: focused Worker assignment submission tests passed 14/14,
    full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 66. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `34f4483`.

- 2026-07-02 Worker assignment rubric transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 71
    verifier-enforced Worker PostgreSQL wrappers by moving assignment rubric
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `assignment.review` authorization, assignment row locking,
    teacher/classroom scope checks, curriculum standard validation, rubric
    settings persistence, sealed audit append, secret-field assertions, and
    protected SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 71 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment rubric writes.
  - Verification: focused Worker assignment rubric tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 67. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `c285a83`.

- 2026-07-02 Worker template rollback transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 70
    verifier-enforced Worker PostgreSQL wrappers by moving template rollback
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `template.publish` authorization, template row locking,
    rollback target validation, rollback artifact creation, template
    persistence, sealed audit append, lineage projection, secret-field
    assertions, and protected SQL ordering while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 70 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template rollback.
  - Verification: focused Worker template rollback tests passed 6/6, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 68. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `30a7473`.

- 2026-07-02 Worker template version transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 69
    verifier-enforced Worker PostgreSQL wrappers by moving template version
    creation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `template.publish` authorization, template row locking,
    archived-template guard, version artifact creation, template persistence,
    approval/review-task/admin-notification operational records, sealed audit
    append, lineage projection, secret-field assertions, and protected SQL
    ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 69 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template version creation.
  - Verification: focused Worker template version tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 69. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `b31eaa0`.

- 2026-07-02 Worker template assignment transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 68
    verifier-enforced Worker PostgreSQL wrappers by moving template assignment
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `assignment.create` authorization, tenant policy read,
    template and classroom row locking, template assignability and classroom
    scope checks, curriculum standard validation, LMS integration guard,
    policy decision persistence, resource and assignment inserts, template
    usage update, sealed audit append, secret-field assertions, and protected
    SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 68 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template assignment.
  - Verification: focused Worker template assignment tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 70. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `82565ad`.

- 2026-07-02 Worker assignment creation transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 67
    verifier-enforced Worker PostgreSQL wrappers by moving assignment creation
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `assignment.create` authorization, tenant policy read,
    classroom row locking and scope checks, optional approval validation,
    policy decision persistence, resource and assignment inserts, sealed audit
    append, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 67 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including assignment creation.
  - Verification: focused Worker assignment creation tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 71. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `5ab14dc`.

- 2026-07-02 Worker template use transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 66
    verifier-enforced Worker PostgreSQL wrappers by moving template usage
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `resource.generate` authorization, template visibility and
    blocked-state checks, usage projection persistence, sealed audit append,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 66 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template usage.
  - Verification: focused Worker template use tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 72. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `2dfa40f`.

- 2026-07-02 Worker template governance transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 65
    verifier-enforced Worker PostgreSQL wrappers by moving template governance
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `template.publish` authorization, template row locking,
    organization-unit scope checks, governance projection persistence, sealed
    audit append, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 65 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template governance.
  - Verification: focused Worker template governance tests passed 7/7, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 73. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `18be2b3`.

- 2026-07-02 Worker template publish transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 64
    verifier-enforced Worker PostgreSQL wrappers by moving template publish
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `template.publish` authorization, approval row locking,
    duplicate approval guard, open policy-violation gate, organization-unit
    scope checks, policy decision persistence, template insert, sealed audit
    append, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 64 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including template publish.
  - Verification: focused Worker template publish tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 74. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `9fce9c9`.

- 2026-07-02 Worker IdP directory sync job transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 63
    verifier-enforced Worker PostgreSQL wrappers by moving IdP directory sync
    job upsert writes off copied `connect -> BEGIN SERIALIZABLE -> COMMIT/
    ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, serializable isolation,
    existing-job row locking, job payload validation, webhook secret encryption,
    sealed operational record persistence, sealed audit append,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 63 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including IdP directory sync job upsert.
  - Verification: focused Worker IdP directory sync job tests passed 13/13,
    full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 75. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `2495566`.

- 2026-07-02 Worker IdP directory sync transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 62
    verifier-enforced Worker PostgreSQL wrappers by moving IdP directory sync
    run writes off copied `connect -> BEGIN SERIALIZABLE -> COMMIT/ROLLBACK ->
    end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, serializable isolation,
    directory sync apply planning, staff/session/audit persistence, sealed
    operational evidence, secret-field assertions, and protected SQL ordering
    while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 62 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including IdP directory sync.
  - Verification: focused Worker IdP directory sync tests passed 18/18, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 76. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `5ddec7a`.

- 2026-07-02 Worker SSO claims evaluation transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 61
    verifier-enforced Worker PostgreSQL wrappers by moving SSO claims
    evaluation writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, tenant SSO/security policy
    row lock, claim-mapping readback, claims evaluation result construction,
    sealed audit append, secret-field assertions, and protected SQL ordering
    while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 61 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including SSO claims evaluation.
  - Verification: focused SSO claims evaluation Worker tests passed 4/4, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 77. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `f1eb16c`.

- 2026-07-02 Worker tenant plan transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 60
    verifier-enforced Worker PostgreSQL wrappers by moving tenant billing plan
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `billing.manage` authorization, tenant plan row lock, live
    usage read, capacity guard, billing plan persistence, persisted plan
    hydration, sealed audit append, secret-field assertions, and protected SQL
    ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 60 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including tenant plan.
  - Verification: focused tenant plan Worker tests passed 10/10, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 78. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `aeb341e`.

- 2026-07-02 Worker tenant security policy transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 59
    verifier-enforced Worker PostgreSQL wrappers by moving tenant security
    policy writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, current policy row lock,
    policy mutation build step, policy persistence, persisted policy hydration,
    sealed audit append, secret-field assertions, and protected SQL ordering
    while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 59 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including tenant security policy.
  - Verification: focused tenant security policy Worker tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 77. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `7d103ae`.

- 2026-07-02 Worker tenant export policy transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 58
    verifier-enforced Worker PostgreSQL wrappers by moving tenant export policy
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `branding.manage` authorization, export policy payload
    persistence, persisted export policy hydration, sealed audit append,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 58 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including tenant export policy.
  - Verification: focused tenant export policy Worker tests passed 8/8 across
    guard/rollback and sealed-audit success paths, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 78. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `1ae76de`.

- 2026-07-02 Worker launch operations policy transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 57
    verifier-enforced Worker PostgreSQL wrappers by moving launch operations
    policy writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `implementation.manage` authorization, policy payload
    persistence, persisted policy hydration, sealed audit append,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 57 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including launch operations policy.
  - Verification: focused launch operations policy Worker tests passed 8/8,
    full `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 79. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `cd43926`.

- 2026-07-02 Worker launch SLA monitor transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 56
    verifier-enforced Worker PostgreSQL wrappers by moving launch SLA monitor
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `implementation.manage` authorization, scheduled/manual
    trigger handling, organization-unit and launch-operations policy reads,
    work-order row locks, SLA review computation, digest persistence, admin
    notification persistence, sealed audit append, queue hydration,
    secret-field assertions, and protected SQL ordering while centralizing only
    transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 56 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including launch SLA monitor.
  - Verification: focused launch SLA monitor Worker tests passed 8/8, full
    `cloudflare/api-worker.test.ts` passed 936/936, and `npm run
    verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. The
    current measured non-helper Worker PostgreSQL transaction lifecycle count
    is 80. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this local-safe refactor. Code
    commit: `ffece15`.

- 2026-07-02 Worker launch work-order SLA review transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 55
    verifier-enforced Worker PostgreSQL wrappers by moving launch work-order
    SLA review writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `implementation.manage` authorization, organization-unit and
    launch-operations policy reads, work-order row locks, SLA review
    computation, operational-record persistence, admin notification
    persistence, sealed audit append, queue hydration, secret-field assertions,
    and protected SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 55 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including launch work-order SLA review.
  - Verification: focused launch work-order SLA review Worker tests passed
    7/7, full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. The current measured non-helper Worker
    PostgreSQL transaction lifecycle count is 81. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this local-safe refactor. Code commit: `84c8ca2`.

- 2026-07-02 Worker launch work-order update transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 54
    verifier-enforced Worker PostgreSQL wrappers by moving launch work-order
    update writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `implementation.manage` authorization, organization-unit
    lookup, work-order row lock, object-scope authorization, owner resolution,
    policy-violation resolution, notification persistence, sealed operational
    records, sealed audit append, secret-field assertions, and protected SQL
    ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 54 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including launch work-order update.
  - Verification: focused launch work-order update Worker tests passed 5/5,
    full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `5148b01`.

- 2026-07-02 Worker incident transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage to 53 verifier-enforced
    Worker PostgreSQL wrappers by moving incident create/update writes off
    copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks and
    by correcting the contract helper list to include the already-helper-backed
    AI safety and IdP directory hardening writes.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `implementation.manage` authorization, owner resolution,
    incident row locks, payload digest verification, notification/work-order
    persistence, sealed operational records, sealed audit append, queue
    hydration, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 53 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies,
    including AI safety hardening, IdP directory hardening, incident create,
    and incident update.
  - Verification: focused incident Worker tests passed 12/12, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `b65c8e4`.

- 2026-07-02 Worker IdP directory hardening transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 50 to 51 Worker
    PostgreSQL wrappers by moving IdP directory hardening writes off copied
    `connect -> BEGIN SERIALIZABLE -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Reused the shared helper's explicit `beginStatement` support so the route
    still opens `BEGIN ISOLATION LEVEL SERIALIZABLE` while rollback, commit,
    and client-end handling are centralized.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, tenant SSO/security settings
    lock, organization-unit lookup, staff row locks, generated dry-run/apply
    payloads, sealed operational records, sealed audit append, evidence
    hydration, secret-field assertions, and protected SQL ordering while
    centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 51 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused IdP directory Worker tests passed 41/41, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `e5f61e8`.

- 2026-07-02 Worker AI safety hardening transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 49 to 50 Worker
    PostgreSQL wrappers by moving AI safety hardening writes off copied
    `connect -> BEGIN SERIALIZABLE -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Added explicit `beginStatement` support to the shared helper so serializable
    write paths keep `BEGIN ISOLATION LEVEL SERIALIZABLE` while still sharing
    rollback, commit, and client-end handling.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, flagged evaluation row locks,
    review-note fail-closed validation, evaluation hardening updates, sealed
    audit append, evidence hydration, secret-field assertions, and protected SQL
    ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 50 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused AI safety hardening Worker tests passed 9/9, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor. Code commit: `dce8287`.

- 2026-07-02 Worker AI media asset lifecycle transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 48 to 49 Worker
    PostgreSQL wrappers by moving AI media asset quarantine/delete lifecycle
    writes off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle
    blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, current asset readback,
    deleted-asset quarantine conflict handling, idempotent delete behavior,
    lifecycle metadata patching, lifecycle outbox insertion, secret-field
    assertions, and protected SQL ordering while centralizing only transaction
    plumbing.
  - `verify:cloudflare-api-worker` now requires all 49 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused AI media asset lifecycle Worker tests passed 7/7,
    full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor.

- 2026-07-02 Worker AI job submission transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 47 to 48 Worker
    PostgreSQL wrappers by moving AI generation job submission off copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `resource.generate` authorization, idempotency claim/replay,
    request-hash binding, AI governance/budget evaluation, job insert, budget
    reservation, provider credential last-used update, outbox insert, readback,
    idempotency completion, secret-field assertions, and protected SQL ordering
    while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 48 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused AI job submission Worker tests passed 4/4, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor.

- 2026-07-02 Worker AI outbox write transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 43 to 47 Worker
    PostgreSQL wrappers by moving AI outbox claim, AI outbox dispatch-result,
    AI outbox retry, and Queue consumer dispatch-result persistence off copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization for HTTP-triggered operations,
    Queue consumer tenant binding, claim/retry/dispatch status transitions,
    retry scheduling payloads, secret-safe provider error handling, and
    protected SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 47 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused AI outbox Worker tests passed 30/30, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor.

- 2026-07-02 Worker AI admin write transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 40 to 43 Worker
    PostgreSQL wrappers by moving AI model config upsert, AI model config policy
    rollback, and AI provider credential upsert off copied
    `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, `security.manage` authorization, provider default upsert,
    model-config readback, policy rollback metadata, credential rotation
    validation, previous-credential disabling, redacted credential DTO handling,
    and protected SQL ordering while centralizing only transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 43 helper-covered functions
    to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused AI admin Worker tests passed 25/25, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor.

- 2026-07-02 Worker non-AI read-model transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 33 to 40 Worker
    read-model wrappers by moving analytics, implementation readiness, launch
    evidence, district launch console, renewal evidence, generated resources,
    and usage report off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end`
    lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, route permission authorization, operational-record digest
    verification, launch/readiness packet assembly, period-bounded usage
    filters, generated-resource tenant validation, and protected SQL ordering
    while centralizing only the transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 40 helper-covered
    read-model functions to use the shared helper and rejects reintroduced
    local `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. No Cloudflare remote resource, Clerk resource,
    KMS resource, or managed PostgreSQL smoke was touched by this local-safe
    refactor.

- 2026-07-02 Worker AI read-model transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 23 to 33 Worker
    read-model wrappers by moving AI provider credentials, AI operations
    evidence, AI generation job list/detail, AI media asset list/access, AI
    outbox events, AI budget, AI model configs, and AI provider observability
    off copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, route permission authorization, provider credential redaction,
    operations evidence digest verification, media asset availability checks,
    budget period calculation, model-config filters, and protected SQL ordering
    while centralizing only the transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 33 helper-covered
    read-model functions to use the shared helper and rejects reintroduced
    local `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: full `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. Live Cloudflare Hyperdrive was read-only
    verified as connected to DigitalOcean Postgres before this slice, but no
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL mutation smoke was changed by this refactor.

- 2026-07-02 Worker read-model transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from 15 to 23 Worker
    read-model wrappers by moving AI safety evaluation summary, AI evaluation
    regression report, AI policy decisions, curriculum coverage, risk
    register, progress analytics, student assignments, and template lineage off
    copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, route permission authorization, student/template object-scope
    checks, student assignment read audit persistence, and protected SQL
    ordering while centralizing only the transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 23 helper-covered
    read-model functions to use the shared helper and rejects reintroduced
    local `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused Worker route tests passed 34/34, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`,
    `npm run verify:enterprise-continuity-ledger`, and `git diff --check`
    passed. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this slice.

- 2026-07-02 Worker operational-read transaction helper expansion
  - Extended `withWorkerPostgresTransaction` coverage from the first seven
    operational-read wrappers to 15 total wrappers by moving procurement
    readiness, SSO readiness, IdP directory readiness, trust evidence, LMS sync
    queue, launch work-order queue, incident queue, and review task queue off
    copied `connect -> BEGIN -> COMMIT/ROLLBACK -> end` lifecycle blocks.
  - Preserved route-local session proof extraction, PostgreSQL `app.tenant_id`
    RLS context, permission authorization, object/scope checks, and protected
    SQL ordering while centralizing only the transaction plumbing.
  - `verify:cloudflare-api-worker` now requires all 15 operational-read
    functions to use the shared helper and rejects reintroduced local
    `BEGIN`/`ROLLBACK`/`end` lifecycle copies in those function bodies.
  - Verification: focused Worker route tests passed 18/18, full
    `cloudflare/api-worker.test.ts` passed 936/936, and
    `npm run verify:cloudflare-api-worker`, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`,
    `npm run verify:enterprise-continuity-ledger`, and `git diff --check`
    passed. No Cloudflare remote resource, Clerk resource, KMS resource, or
    managed PostgreSQL smoke was touched by this slice.

- 2026-07-01 Generate-resource legacy harness relocation
  - Moved the retired local Express API runtime out of `server/api` and into
    `server/legacy/legacyExpressApi.ts`; `server/api/generate-resource.ts`
    is now a framework-free compatibility shim for tests and typed imports.
  - Preserved health, metrics authorization, readiness drain, route
    registration, rate limiting, local dotenv loading, and production-start
    fail-closed behavior while moving legacy dev/start scripts and the
    local build entrypoint to the explicit legacy harness location.
  - `npm run verify:legacy-express-retirement` now reports 0 remaining legacy
    Express source files in `server/api`, with the maximum pinned at 0.
  - Report export mutations now release the UI save lock after the
    authoritative export snapshot is persisted, then refresh usage, renewal,
    launch, trust, and audit read models in a guarded background refresh so
    consecutive report exports do not block on secondary read-model latency.
  - Verification: `npm run verify:enterprise-database-completion` returned
    992/992 checks passed, file UI smoke returned 12 surfaces and 180 observed
    endpoints, and Postgres UI smoke returned 13 surfaces and 164 observed
    endpoints.

- 2026-07-01 AI route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseAiRoutes.ts` and its focused AI route harness by
    moving them onto the shared framework-neutral route registrar, request,
    and responder contracts.
  - Preserved provider credential, budget, observability, operations evidence,
    model config, AI job, media asset, outbox dispatch/retry, fal.ai webhook,
    permission gate, idempotency replay/failure, signed webhook validation,
    payload safety, and secret redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 1 remaining legacy
    Express source file, down from 2, with the maximum pinned at 1.

- 2026-07-01 Learning operations route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseLearningOperationsRoutes.ts` and its focused route
    harness by moving them onto the shared framework-neutral route registrar,
    request, and responder contracts.
  - Preserved implementation checklist/activation, session revocation and
    policy exceptions, assignment creation/delivery/rubric/submission/review,
    LMS sync/retry, service-health/trust summaries, approval submission,
    review task, permission gate, idempotency replay/failure, object-ownership,
    and secret redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 2 remaining legacy
    Express source files, down from 3, with the maximum pinned at 2.

- 2026-07-01 Identity access route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseIdentityAccessRoutes.ts` and its focused unit route
    harness by moving them onto the shared framework-neutral route registrar,
    request, and responder contracts.
  - Preserved RBAC role/user mutations, access reviews, deprovisioning,
    invitation/idempotency flows, demo/SSO session bootstrap, signed SSO JWT
    verification handoff, secure session cookie behavior, IdP directory
    readiness/hardening/sync/job/webhook flows, permission gates, replay
    controls, and secret redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 3 remaining legacy
    Express source files, down from 4, with the maximum pinned at 3.

- 2026-07-01 Overview route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseOverviewRoutes.ts` and its focused route harness by
    moving them onto the shared framework-neutral route registrar, request, and
    responder contracts.
  - Preserved enterprise snapshot, analytics, resource history, risk,
    curriculum, implementation readiness, audit, report export, idempotency,
    student-assignment object gate, permission gate, and secret redaction
    behavior.
  - `npm run verify:legacy-express-retirement` now reports 4 remaining legacy
    Express source files, down from 5, with the maximum pinned at 4.

- 2026-07-01 Governance route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseGovernanceRoutes.ts` and its focused route harness by
    moving them onto the shared framework-neutral route registrar, request, and
    responder contracts.
  - Preserved workspace mode, SSO, SSO readiness/hardening, SSO claim mapping
    and evaluation, security/export/branding/launch/billing policy, compliance
    violation, organization unit, validation, permission gate, and secret
    redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 5 remaining legacy
    Express source files, down from 6, with the maximum pinned at 5.

- 2026-07-01 Resource generation route Express type removal
  - Removed the direct Express type dependency from
    `server/api/resourceGenerationRoutes.ts` and its focused route harness by
    moving them onto the shared framework-neutral route registrar, request, and
    responder contracts.
  - Preserved production PostgreSQL-governed AI runtime fail-closed behavior,
    `resource.generate` permission gating, AI policy preflight, synchronous AI
    job execution, safety evaluation, and PostgreSQL idempotency replay/failure
    behavior.
  - `npm run verify:legacy-express-retirement` now reports 6 remaining legacy
    Express source files, down from 7, with the maximum pinned at 6.

- 2026-07-01 Roster route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseRosterRoutes.ts` and its focused route harness by
    moving them onto the shared framework-neutral route registrar, request, and
    responder contracts.
  - Preserved teacher-seat, classroom, student, roster import, roster sync job,
    roster import issue, admin notification, idempotency, permission gate, and
    secret redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 7 remaining legacy
    Express source files, down from 8, with the maximum pinned at 7.

- 2026-07-01 Launch operations route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseLaunchOperationsRoutes.ts` by moving it onto the
    shared framework-neutral route registrar, ingress, and responder contracts.
  - Preserved launch work-order, incident, customer-success, validation,
    permission gates, timeout error, redaction, and route-matrix behavior.
  - `npm run verify:legacy-express-retirement` now reports 8 remaining legacy
    Express source files, down from 9, with the maximum pinned at 8.

- 2026-07-01 Data governance route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseDataGovernanceRoutes.ts` by moving it onto the shared
    framework-neutral route registrar, ingress, and responder contracts.
  - Tightened `EnterpriseRouteResponder.status()` to preserve chainable
    `status(...).json(...)` semantics for idempotent route helpers without
    importing framework response types.
  - Preserved data export, retention, subject-request, hardening validation,
    permission gates, idempotency replay, and snapshot redaction behavior.
  - `npm run verify:legacy-express-retirement` now reports 9 remaining legacy
    Express source files, down from 10, with the maximum pinned at 9.

- 2026-07-01 Template route Express type removal
  - Removed the direct Express type dependency from
    `server/api/enterpriseTemplateRoutes.ts` by introducing a narrow
    framework-neutral route registrar and responder boundary.
  - Preserved the existing Zod validation, object permission gates,
    snapshot-sanitization behavior, and template/approval route semantics while
    keeping the legacy local harness structurally compatible.
  - `npm run verify:legacy-express-retirement` now reports 10 remaining legacy
    Express source files, down from 11, with the maximum pinned at 10.

- 2026-07-01 Cloudflare approval evidence writer hardening
  - Hardened `cloudflare:approval-evidence:write` so external signed approval
    JSON is validated before it is written to `work/`.
  - The writer now rejects wrong schemas, wrong approval models, generated
    templates, oversized payloads, secret-like key names, and secret-like values
    such as Cloudflare tokens, GitHub tokens, private keys, bearer values, or
    credential-bearing database URLs before persistence.
  - This does not supply the real production approval. Protected Cloudflare
    closure still requires native GitHub reviewer protection or a final
    RS256-signed, candidate-bound approval manifest plus the protected workflow
    run and live edge evidence.

- 2026-07-01 Production-only AWS KMS evidence collector
  - Product decision: keep managed KMS to 8 production AWS KMS keys only; do
    not create the extra 8 staging managed keys. Staging remains allowed only
    under a no-customer-data/no-production-secrets constraint.
  - Updated `docs/enterprise-kms-keyring.json` so the checked-in plan requires
    the 8 `classroom-prod-*` AWS KMS aliases and zero managed staging keys.
  - Added `db:kms-keyring-live-evidence:collect:aws` as a read-only AWS CLI
    collector for existing aliases. It reads KMS aliases, key metadata,
    rotation status, and caller identity, then writes only SHA-256 provider
    digests plus a redacted inventory under `work/`.
  - The collector fails closed without platform/security approval hashes,
    a change ticket, enabled keys, rotation, no pending deletion, and a valid
    live evidence gate.

- 2026-07-01 Live response redaction evidence operator template
  - Added `response:redaction-evidence:template` to generate
    `work/enterprise-live-response-redaction-evidence.template.json` for
    protected response-redaction sign-off preparation.
  - The template covers all required high-risk endpoint families and stores
    only digest placeholders, redaction assertions, reviewer metadata, and safe
    replacement text without raw response bodies, raw headers, cookies,
    authorization values, session tokens, provider keys, database URLs, or user
    emails.
  - The analyzer rejects `templateOnly: true`, so this is an operator checklist
    and cannot satisfy production response-redaction sign-off without reviewed
    live runtime samples.

- 2026-07-01 SSO live evidence operator template
  - Added `sso:live-evidence:template` to generate
    `work/enterprise-sso-live-evidence.template.json` for protected production
    SSO cutover preparation.
  - The template records required IdP/JWKS, audience, tenant, validation
    command, and sanitized evidence fields without raw JWTs, key bodies,
    database URLs, provider API keys, bearer tokens, environment assignments,
    or user emails.
  - `analyzeEnterpriseSsoLiveEvidencePayload` rejects `templateOnly: true`, so
    this is an operator checklist and cannot satisfy production SSO cutover
    without a verified short-lived live IdP JWT.

- 2026-07-01 PostgreSQL database credential isolation evidence operator template
  - Added `db:credential-isolation-live-evidence:template` to generate
    `work/enterprise-database-credential-isolation-evidence.template.json` for
    the production database credential cutover manifest.
  - The template includes required aggregate assertion, role binding, role
    summary, grant/policy, membership, review, environment, and schema fields
    without raw database URLs, credential values, tokens, connection strings,
    environment assignments, or emails.
  - The analyzer rejects `templateOnly: true`, so this is an operator aid and
    cannot satisfy production database credential cutover until replaced by
    aggregate live PostgreSQL role/grant/policy evidence.

- 2026-07-01 PostgreSQL session authority evidence operator template
  - Added `db:session-authority-live-evidence:template` to generate
    `work/enterprise-session-authority-live-evidence.template.json` for the
    production runtime-auth cutover manifest.
  - The template includes all required aggregate assertion, metric, authority,
    review, tenant, API origin, and schema fields without raw session tokens,
    token hashes, session ids, user emails, cookies, authorization headers,
    JWTs, or database connection strings.
  - The analyzer rejects `templateOnly: true`, so this is an operator aid and
    cannot satisfy production runtime-auth cutover until replaced by aggregate
    live PostgreSQL evidence.

- 2026-07-01 Auth key custody evidence operator template
  - Added `db:auth-key-custody-evidence:template` to generate
    `work/enterprise-auth-key-custody-evidence.template.json` for the protected
    Clerk/session secret custody manifest.
  - The template includes all required Clerk, session authority, custodian,
    approval, secret ref, and Worker secret policy fields while using only
    placeholder SHA-256 digests and safe replacement text.
  - The semantic gate rejects `templateOnly: true`, so this is an operator aid
    and cannot satisfy production auth cutover until replaced by real protected
    evidence.

- 2026-07-01 Cloudflare external approval evidence template
  - Added `cloudflare:approval-evidence:template` to generate
    `work/cloudflare-production-approval-evidence.template.json` for the
    `external_signed_approval` fallback.
  - The template mirrors the resolved API Worker and edge Worker candidate
    ids, rollback ids, route pattern, change ticket, git SHA, source reports,
    and bundle digest slots expected by `verify:cloudflare-approval-evidence:env`.
  - The approval validator rejects `templateOnly: true`, so the template cannot
    satisfy protected promotion until it is filled, reviewed, and RS256-signed
    for the final candidate.

- 2026-07-01 KMS live evidence operator template
  - Added `db:kms-keyring-live-evidence:template` to generate
    `work/enterprise-kms-keyring-live-evidence.template.json` from the checked-in
    keyring.
  - The template includes the 8 planned production AWS aliases and only
    placeholder SHA-256 digest fields, so operators can populate
    `PRODUCTION_KMS_KEYRING_LIVE_EVIDENCE_JSON` from provider inventory without
    copying raw provider key ids, ARNs, URLs, tokens, or secret values.
  - The semantic gate rejects the template through `templateOnly: true`; this
    is a preparation aid, not live provider proof. Remaining closure is still
    provider-side key provisioning plus protected live evidence.

- 2026-07-01 KMS keyring live evidence gate
  - Added `digentra-enterprise-kms-keyring-live-evidence-v1` for provider-side
    proof that the 8 production Classroom AWS KMS aliases exist.
  - Protected release now materializes
    `PRODUCTION_KMS_KEYRING_LIVE_EVIDENCE_JSON` into
    `work/enterprise-kms-keyring-live-evidence.json` and runs
    `verify:enterprise-kms-keyring-live-evidence:env` before the release gate.
  - The evidence is SHA-256-bound to `docs/enterprise-kms-keyring.json` and
    rejects raw provider key ids, ARNs, URLs, tokens, secret values, shared
    Digentra/Core key scope, stale observations, or rotation/deletion-protection
    drift.

- 2026-07-01 Enterprise KMS keyring contract
  - Added the secret-free Classroom KMS keyring plan, now narrowed to 8
    production AWS KMS keys across database backup, AI provider credentials,
    webhook/outbox, auth/session, SSO/IdP material, release signing, media
    assets, and data exports.
  - `verify:enterprise-kms-keyring` now fails closed on shared Digentra/Core
    scope, per-tenant KMS defaults, managed local-development KMS, count drift,
    missing purpose keys, rotation drift, or raw secret-like material.
  - This is not live provider closure; the next live step is provisioning the
    provider keys and attaching protected custody evidence without committing
    live key ids or raw secrets.

- 2026-07-01 Cloudflare approval preflight diagnostics
  - Tightened `verify:cloudflare-approval-evidence:env` so failed protected
    promotion now writes a secret-free preflight summary, not only raw
    violations.
  - The summary reports missing candidate env keys, required
    `external_signed_approval` public-key inputs, signed approval evidence
    readiness, signed-artifact evidence readiness, API/edge Worker dry-run
    bundle readiness, and concrete next actions.
  - No secret values, raw approval JSON, token material, or public-key body are
    serialized into the report; tests assert the public-key placeholder does
    not leak.
  - This does not close the live approval blocker. It makes the next protected
    workflow failure actionable without weakening the fail-closed gate.

- 2026-07-01 Cloudflare pre-promotion approval gate
  - Added `verify:cloudflare-approval-evidence:env` as a separate protected
    production gate that runs after both API Worker and edge Worker candidate
    version ids are uploaded/resolved and before either `wrangler versions
    deploy` command can run.
  - The gate builds a candidate approval manifest from resolved API/edge Worker
    version ids, dry-run bundle digests, rollback ids, route pattern, change
    ticket, git SHA, signed-artifact evidence digest, and required source
    reports, then validates either native GitHub environment protection or the
    signed external approval fallback against that candidate.
  - The protected workflow now materializes signed approval evidence before the
    approval gate, runs the approval gate before API Worker deploy, and then
    deploys API Worker before edge Worker promotion.
  - Focused protected-deployment tests now prove valid candidate-bound approval,
    target drift rejection, and late approval-gate rejection. Static
    `verify:cloudflare-protected-deployment` also passes.
  - Remaining live closure is still external: provide real native GitHub
    required-reviewer protection or real signed approval evidence, then run the
    protected Cloudflare workflow and collect live DNS/route/runtime evidence.

- 2026-07-01 Cloudflare GitHub environment protection live gate
  - Attempted to set `required_reviewers`, `prevent_self_review=true`, and
    `can_admins_bypass=false` on the GitHub `cloudflare-production`
    environment using the REST environment API.
  - GitHub rejected the required-reviewers protection rule with HTTP 422,
    stating that the current billing plan does not support the rule.
  - Added live protection validation to
    `verify:cloudflare-protected-deployment:env`. The current-env verifier now
    queries the GitHub environment through `gh api` and fails unless
    `required_reviewers` exists, reviewer count is positive,
    `prevent_self_review=true`, and `can_admins_bypass=false`.
  - The workflow now exposes `GH_TOKEN` and `deployments: read` so the protected
    deployment job can perform this read-only policy check before promotion.
  - Current live result: `cloudflare-production` has empty protection rules,
    `reviewerCount=0`, and `can_admins_bypass=true`, so protected promotion is
    correctly blocked before DNS/route traffic evidence can be claimed.

- 2026-07-01 Cloudflare API Worker metrics secret bootstrap
  - Created the GitHub `cloudflare-production` environment and set
    `ENTERPRISE_METRICS_ACCESS_TOKEN` as an environment secret without printing
    the generated value.
  - Set the same freshly generated value as the
    `digentra-classroom-api-production` Cloudflare Worker secret using
    `wrangler secret put` over stdin with `WRANGLER_LOG=none`.
  - Read-only inventory now shows the GitHub environment exists, the GitHub
    environment secret name is present, and the API Worker secret list contains
    `ENTERPRISE_METRICS_ACCESS_TOKEN` as `secret_text`.
  - `npm run verify:cloudflare-remote-resources:env` now passes 9/9, covering
    API Worker, edge Worker, dispatch Queue, DLQ, Hyperdrive, and Worker secret
    inventory.
  - GitHub rejected wait-timer environment protection on the current billing
    plan, so `cloudflare-production` currently has no protection rules. Do not
    treat this as protected promotion closure until the required-reviewer
    policy is configured or the approval model is explicitly revised.

- 2026-07-01 Clerk Expo session exchange wiring
  - Clerk CLI login, app link, and `clerk env pull` were completed locally; the
    pulled `.env.local` remains uncommitted.
  - Added `@clerk/expo` and `EnterpriseClerkProvider`, wrapping the Expo root
    layout while keeping web on browser cookies and native on Clerk's Expo token
    cache.
  - Added the hardcoded product audience/template constant
    `digentra-classroom-api` and wired the SSO callback screen to request a
    Clerk session JWT only when Clerk is loaded and signed in.
  - The callback still exchanges through `/api/enterprise/auth/sso-session` and
    only persists tenant account selection after the backend Digentra session is
    issued.
  - Static verifiers now require the provider file, token-cache boundary, Clerk
    callback token path, and Clerk-specific callback parser tests.
  - The session/tenant E2E sweep initially caught a regression where a status
    dependency cancelled the in-flight exchange after a 201 backend response;
    that effect loop was fixed and the sweep now passes.
  - Remaining live auth closure: configure/prove the production Clerk instance,
    JWT template, issuer/JWKS, and deployed session authority evidence.

- 2026-07-01 Cloudflare API Worker signed-artifact bundle proof
  - Changed `deploy:cloudflare-api:dry-run` from log-only
    `wrangler deploy --dry-run` to config-bound
    `wrangler versions upload --dry-run --outdir work/cloudflare-api-worker-dry-run`
    for `digentra-classroom-api-production`.
  - The signed-artifacts workflow now uploads
    `work/cloudflare-api-worker-dry-run` alongside the dry-run log, API Worker
    contract report, and Hyperdrive report.
  - `verify:enterprise-signed-artifacts` now requires
    `apiWorkerDryRunBundlePath` for the `cloudflare_api_worker` artifact and
    local integrity validation rejects missing or empty dry-run bundle
    directories before protected release can claim signed API Worker evidence.
  - Local proof: `npm run deploy:cloudflare-api:dry-run` produced three files
    under `work/cloudflare-api-worker-dry-run` totaling 7.3 MB.

- 2026-07-01 Cloudflare API Worker protected version promotion gate
  - Protected `cloudflare-production` deployment now requires
    `previous_api_worker_version_id` in addition to the edge Worker rollback
    version.
  - The workflow captures API Worker versions before/after upload, uploads a
    config-bound `wrangler.api.jsonc` production version, resolves the new
    version id into `CLOUDFLARE_API_WORKER_VERSION_ID`, deploys it at 100%,
    and captures `work/cloudflare-api-worker-deployment-status.json` before
    edge Worker promotion.
  - `build-cloudflare-protected-deployment-evidence.mjs` and
    `verify:cloudflare-protected-deployment` now require API Worker bundle
    digest, version capture, status JSON, rollback command, traffic switch
    proof, and matching `cloudflare_api_worker` signed-artifact digest.
  - Local verification: focused protected deployment/version tests 12/12,
    `npm run verify:cloudflare-protected-deployment`,
    `npm run verify:cloudflare-deployment`,
    `npm run verify:enterprise-secops-provenance`, and
    `npm run verify:enterprise-production-config` passed. Live closure still
    requires the approved workflow run with real previous API/edge Worker
    version ids, GitHub environment secrets, DNS/route evidence, and runtime
    E2E evidence.

- 2026-07-01 Cloudflare API Worker secret sync workflow gate
  - Added a protected `cloudflare-production` workflow step that takes
    `ENTERPRISE_METRICS_ACCESS_TOKEN` from GitHub environment secrets, refuses
    an empty value, writes it to `digentra-classroom-api-production` with
    `wrangler secret put` over stdin, and runs before
    `npm run verify:cloudflare-remote-resources:env`.
  - Tightened both the Cloudflare protected deployment contract and the remote
    resource contract so secret sync must exist and run before the remote
    Worker/Queue/Hyperdrive/secret inventory gate.
  - No Cloudflare secret value was read, printed, set, or modified in the local
    slice. The next live closure remains an approved protected workflow run
    with the GitHub `ENTERPRISE_METRICS_ACCESS_TOKEN` environment secret set.

- 2026-07-01 Cloudflare Worker secret inventory gate (`3ad27ec`)
  - Extended `npm run verify:cloudflare-remote-resources` and
    `npm run verify:cloudflare-remote-resources:env` so the protected
    Cloudflare resource gate also checks Worker secret inventory by name.
  - The API Worker requires `ENTERPRISE_METRICS_ACCESS_TOKEN` as a remote
    Cloudflare Worker secret. IdP webhook encryption and media storage secrets
    become required only when their Worker feature flags are enabled.
  - Raw database URLs, migration URLs, backup encryption keys, global
    provider API keys, and persistent session-token secrets remain forbidden
    Worker bindings. The edge Worker currently fails closed if any remote
    secret is present.
  - Current live result: resource inventory is present, but
    `npm run verify:cloudflare-remote-resources:env` fails closed because
    `ENTERPRISE_METRICS_ACCESS_TOKEN` is missing from
    `digentra-classroom-api-production`.

- 2026-07-01 Cloudflare remote resource creation and deploy
  - Created the Cloudflare production AI outbox dead-letter Queue
    `digentra-classroom-ai-outbox-dispatch-dlq` and dispatch Queue
    `digentra-classroom-ai-outbox-dispatch` with 14-day message retention.
  - Deployed `digentra-classroom-api-production`; Cloudflare reports active
    version `e6500b62-649a-4bbd-86c0-a0743624dc92`.
  - Deployed `digentra-classroom-edge-production`; Cloudflare reports active
    version `ea721c64-a760-4d1a-aba2-a92ebe36e2ef`.
  - The resource-only inventory passed after creation and deploy. After the
    Worker secret inventory gate was added, the same current-env command now
    also requires API Worker remote secrets. The dispatch Queue shows one
    producer and one consumer, and
    `wrangler queues consumer list digentra-classroom-ai-outbox-dispatch`
    shows the API Worker consumer wired to the DLQ with batch size 10,
    max retries 5, max concurrency 2, and retry delay 300 seconds.
  - Remaining Cloudflare launch work is API Worker secret inventory,
    DNS/route/live-edge evidence, and the protected production deployment
    evidence packet, not remote Worker/Queue existence.

- 2026-07-01 Cloudflare remote resource inventory gate (`c27d0e05`)
  - Added `npm run verify:cloudflare-remote-resources` for static
    Worker/Queue/DLQ/Hyperdrive inventory wiring and
    `npm run verify:cloudflare-remote-resources:env` for read-only Wrangler
    current-environment proof.
  - Protected Cloudflare production now requires the API Worker, edge Worker,
    AI outbox dispatch Queue, AI outbox dead-letter Queue, and Hyperdrive to
    exist in the Cloudflare account before promotion can pass.
  - This gate became the proof point used before the separately approved
    production resource creation and Worker deploy slice.

- 2026-07-01 route utility Express type removal (`40a8d76`)
  - Removed the Express `Request`/`Response` type dependency from
    `server/api/enterpriseRouteUtils.ts` by introducing minimal
    framework-neutral header-reader and responder contracts for route
    validation/error helpers.
  - Updated the route utility unit test to use those shared contracts instead
    of Express types, keeping the negative validation/redaction coverage tied to
    the framework-neutral boundary.
  - Kept the broader release evidence gates green by updating the protected
    production release fixture for the required legacy-retirement and
    route-side-effect checks, and by making the resource-generation AI safety
    snapshot handoff explicit in `server/api/resourceGenerationRoutes.ts`.
  - `npm run verify:legacy-express-retirement` now reports 11 remaining legacy
    Express source files, down from 12, with the maximum pinned at 11.

- 2026-07-01 idempotency helper Express type removal (`e111733`)
  - Removed the Express type dependency from `server/api/enterpriseRouteIdempotency.ts`
    by introducing framework-neutral request/response contracts for the shared
    idempotent mutation helper.
  - Removed the Express request type from the domain idempotency module,
    `server/enterprise/enterpriseApiIdempotency.ts`, so idempotency-key parsing
    is no longer tied to Express.
  - `npm run verify:legacy-express-retirement` reported 12 remaining legacy
    Express source files, down from 13, with the maximum pinned at 12.

- 2026-07-01 legacy Express retirement contract (`3307e6d`)
  - Added `npm run verify:legacy-express-retirement` as the measurable Express
    retirement gate. It proves `express` is dev-only, production Node/Express
    package scripts remain retired, Cloudflare Worker scripts remain the
    production API surface, CI does not run legacy production artifacts, and the
    remaining legacy Express source allow-list has not expanded.
  - The deletion target became explicit in machine-readable evidence:
    12 allowed `server/api` legacy Express source files remain and the maximum
    is pinned at 12. Any new Express-backed source file or production dependency
    drift fails the gate.
  - `npm run smoke:enterprise-route-matrix` now asserts it is running against
    `api.runtime === "legacy"`, so the 141-route/282-request smoke cannot be
    mistaken for Worker production proof.
  - Production readiness and the security baseline require the retirement
    gate, keeping Express as a bounded local regression harness until the
    remaining 12 source files are deleted or migrated.

- 2026-07-01 invitation/IdP directory route idempotency hardening
  - Brought `POST /api/enterprise/invitations`,
    `POST /api/enterprise/security/idp-directory-sync`,
    `POST /api/enterprise/security/idp-directory-sync/jobs`,
    `POST /api/enterprise/security/idp-directory-sync/jobs/:jobId/run`, and
    `POST /api/enterprise/security/idp-directory-sync/events/:eventId/retry`
    into the shared PostgreSQL route idempotency helper.
  - These routes now require `Idempotency-Key`, bind validated request bodies
    plus route `jobId` or `eventId` into canonical request hashes, replay
    completed responses before duplicate invitation or IdP directory sync
    artifacts, and complete or fail idempotency records around the synchronous
    identity/IdP audit ledger.
  - Updated the web/mobile auth and identity roster API clients plus the shared
    smoke helper so invitation creation and IdP directory sync/job/retry calls
    send generated idempotency keys.
  - `npm run verify:enterprise-route-side-effect-policy` now reports 0
    `required_before_production` routes instead of 5, and strict protected
    mode passes locally.

- 2026-07-01 assignment/LMS route idempotency hardening (`722b4b6`)
  - Brought `POST /api/enterprise/assignments/:id/delivery`,
    `POST /api/enterprise/assignments/:id/lms-sync`, and
    `POST /api/enterprise/lms-sync-runs/:id/retry` into the shared PostgreSQL
    route idempotency helper.
  - These routes now require `Idempotency-Key`, bind route `assignmentId` or
    `runId` plus validated request body into canonical request hashes, replay
    completed responses before duplicate delivery/LMS artifacts, and complete
    or fail idempotency records around the synchronous assignment/LMS audit
    ledger.
  - Updated the web/mobile learning API client and smoke helper so assignment
    delivery, assignment LMS sync, and LMS retry calls send generated
    idempotency keys.
  - `npm run verify:enterprise-route-side-effect-policy` reported 5
    `required_before_production` routes instead of 8 before the follow-up
    invitation/IdP directory hardening slice closed the remaining local
    protected-release side-effect blockers.

- 2026-07-01 roster sync route idempotency hardening (`86eb2e6`)
  - Added a shared Express route idempotency helper and moved data/report export
    routes onto it so future side-effect route hardening does not keep copying
    per-file helper logic.
  - Brought `POST /api/enterprise/roster/sync-jobs` and
    `POST /api/enterprise/roster/sync-jobs/:id/run` into the PostgreSQL API
    idempotency contract. Roster sync upserts and manual runs now require
    `Idempotency-Key`, bind parsed body or route `jobId` into canonical request
    hashes, replay completed responses before duplicate sync artifacts, and
    complete or fail the idempotency record around the synchronous roster audit
    ledger.
  - Updated the web/mobile roster API client and shared smoke helper so roster
    sync job upserts and runs send generated idempotency keys.
  - `npm run verify:enterprise-route-side-effect-policy` now reports 8
    `required_before_production` routes instead of 10. Strict mode still fails
    by design until the remaining 8 side-effect routes are hardened.

- 2026-07-01 data/report export route idempotency hardening (`8ba8135`)
  - Brought Express `POST /api/enterprise/data-governance/exports`,
    `POST /api/enterprise/data-governance/retention-runs`, and
    `POST /api/enterprise/reports/exports` into the PostgreSQL API
    idempotency contract. These routes now require `Idempotency-Key`, bind the
    validated request body plus operation/path into a canonical request hash,
    replay completed responses before creating duplicate export/retention
    artifacts, and complete or fail the idempotency record around the
    synchronous data/report governance ledger.
  - Updated the web/mobile enterprise client helpers so report exports, data
    exports, and retention runs send generated idempotency keys, and extended
    focused route tests for missing-key denial, completed replay, successful
    completion, request-hash binding, and failure marking.
  - `npm run verify:enterprise-route-side-effect-policy` now reports 10
    `required_before_production` routes instead of 13. Strict mode still fails
    by design until the remaining 10 side-effect routes are hardened.

- 2026-07-01 generate-resource route idempotency hardening
  - Brought legacy Express `POST /api/generate-resource` into parity with the
    Worker production path: the route now requires `Idempotency-Key`, binds the
    validated resource input into a canonical request hash, replays completed
    PostgreSQL idempotency records before AI policy/model/evaluation work, and
    completes or fails the idempotency record around synchronous generation plus
    AI safety evaluation.
  - Updated the shared smoke request helper so valid `/api/generate-resource`
    smoke calls send an idempotency key like the web/mobile client. Focused
    route tests now cover missing-key denial, completed replay, successful
    completion, request-hash binding, and failure marking after post-generation
    evaluation failure.
  - `npm run verify:enterprise-route-side-effect-policy` now reports 13
    `required_before_production` routes instead of 14.

- 2026-07-01 AI media/outbox route idempotency hardening (`5d5dfe6`)
  - Added a shared `runIdempotentAiMutation` helper for AI route side-effect
    actions. AI media quarantine/delete and manual AI outbox retry/dispatch now
    require `Idempotency-Key`, bind route object ids into the request hash,
    replay completed responses, and complete/fail PostgreSQL API idempotency
    records.
  - Focused route tests cover missing idempotency denial, completed replay,
    successful completion, and media asset route-param hash binding.
  - `npm run verify:enterprise-route-side-effect-policy` now reports 14
    `required_before_production` routes instead of 18.

- 2026-07-01 mutating route side-effect policy gate (`e4e78a9`)
  - Added `npm run verify:enterprise-route-side-effect-policy` for the P1
    central API validation/idempotency stream. The verifier parses the generated
    141-route enterprise API contract, requires every one of the 97 current
    mutating routes to appear in the checked-in
    `server/api/enterprise-route-side-effect-policy.json` manifest, and writes
    `work/enterprise-route-side-effect-policy-report.json`.
  - The manifest separates implemented replay controls, signed webhook replay
    ledgers, production-disabled demo bootstrap, signed session bootstrap,
    deterministic state updates, tenant-internal audited mutations, and routes
    that still require idempotency/outbox hardening before production.
  - Current blocker count is 0 `required_before_production` routes after the
    AI media/outbox, generate-resource, data/report export, roster sync,
    assignment/LMS, and invitation/IdP directory idempotency slices. Protected
    release still sets `ENTERPRISE_ROUTE_SIDE_EFFECT_POLICY_STRICT=true`, and
    that strict local gate now passes because every classified external
    side-effect route has an implemented idempotency/replay posture.

- 2026-07-01 mutating route validation matrix gate
  - Added `npm run smoke:enterprise-route-validation-matrix` for the P1 central
    API validation stream. The smoke registers all generated Express mutating
    routes in a handler harness under signed session authority, sends polluted
    invalid bodies to all 96 current `POST`/`PATCH`/`PUT` routes, sends invalid
    params to all 39 path-parameter mutating routes, and fails unless the
    boundary returns controlled `400` responses before repository/database work.
  - Fixed seven action routes that previously ignored arbitrary JSON bodies or
    could reach repository/database code before body validation: AI outbox retry,
    compliance violation acknowledge, customer-success health review, invitation
    revoke, roster sync job run, IdP directory event retry, and enterprise
    session revoke.
  - Remaining P1 central API work moved from unsorted classification to the
    route side-effect policy manifest. The local side-effect blocker list is
    now empty; remaining API closure is protected runtime E2E/live edge proof
    that production traffic uses the same fail-closed behavior.

- 2026-07-01 route-matrix and Worker browser runtime gate
  - Added `npm run smoke:enterprise-route-matrix` as a local legacy Express
    regression gate while Worker cutover remains in progress. It reads the
    generated 141-route enterprise API contract and sends 282 HTTP negative
    requests across anonymous and spoofed-header/no-session scenarios, failing
    on unexpected 2xx, 404, 5xx, HTML/stack traces, or secret-shaped leakage.
  - Added `npm run test:e2e:enterprise-worker-runtime` so Expo web runs against
    the Cloudflare API Worker HTTP harness instead of `legacy:api:once`, proves
    the School Console renders Worker fail-closed recovery UI, verifies the
    accessible retry action, observes four Worker tenant routes as 503, and
    writes report/screenshot evidence.
  - Hardened the API Worker CORS migration boundary by allowing
    `X-Digentra-User-Id` and `X-Digentra-Role` preflight headers, using
    `Cross-Origin-Resource-Policy: cross-origin` for CORS-compatible JSON API
    responses, and extending `smoke:cloudflare-api-worker-http-harness` to
    assert disabled-route CORS plus legacy client preflight behavior.
  - Verified with `npm run smoke:enterprise-route-matrix`, `npm run
    test:e2e:enterprise-worker-runtime`, and `npm run
    smoke:cloudflare-api-worker-http-harness`. Continue with remaining
    production live evidence and full Worker/Express retirement; do not treat
    this as live Cloudflare traffic evidence.

- 2026-07-02 Worker browser runtime evidence expansion
  - Commit `d6dc172` expanded `npm run test:e2e:enterprise-worker-runtime`
    from one School Console browser probe to 12 enterprise surfaces running
    against the Cloudflare API Worker HTTP harness without `legacy:api:once`.
  - Each surface now records screenshot evidence, accessible retry-control
    evidence, and browser-observed `503` tenant-route fail-closed responses
    while tenant-data Worker routes remain disabled pending live
    Hyperdrive/session authority.
  - `verify:enterprise-database-completion` now runs that Worker browser E2E
    and validates `work/e2e/enterprise-worker-runtime-browser-report.json` for
    Worker runtime provenance, 12-surface coverage, fail-closed counts, clean
    console evidence, screenshots, and retry controls.
  - Verified with `npm run test:e2e:enterprise-worker-runtime`, focused
    completion contract unit, Worker HTTP harness, Cloudflare API Worker
    contract, typecheck, lint, and diff-check. Continue with successful
    tenant-data Worker parity only after live Hyperdrive/session evidence
    permits enabling those route flags.

- Current Order 6 slice
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    generate-resource initialization path in `8fd6cfe`: `POST
    /api/generate-resource` now enters `initializeGenerateResourceInPostgres`
    through `requiredWorkerSessionProof` and
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before idempotency claims, AI policy decisions, AI generation jobs, budget
    reservations, provider credential updates, resource writes, or audit SQL.
  - Added a generate-resource negative test proving exhausted PostgreSQL route
    quota returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`,
    closes the client, does not invoke the model executor, and never reaches
    idempotency, policy, job, budget, credential, resource, or audit writes.
    The Cloudflare API Worker verifier now extracts
    `initializeGenerateResourceInPostgres` and fails unless it calls the shared
    route authorization/quota helper.
  - Added generate-resource revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, never call the model executor, and stop before
    idempotency, policy, job, budget, credential, resource, or audit SQL. The
    Cloudflare API Worker verifier now requires these behavior test names while
    still running the Worker vitest suite.
  - Verified with focused generate-resource rate-limit test 1/1, full
    `cloudflare/api-worker.test.ts` 916/916,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`. No local or remote PostgreSQL
    database, Cloudflare remote resource, or Clerk resource was touched.
  - Latest local-safe verification for the generate-resource revoked/spoofed
    slice: focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    926/926, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    operational, audit, readiness, queue, and lineage read helper family in
    `a50d968`: progress analytics, student assignments, template lineage,
    service health, continuity, support SLA, accessibility, legal/privacy,
    audit log, audit integrity, procurement readiness, SSO readiness, IdP
    directory readiness, trust evidence, LMS sync queue, launch work-order
    queue, enterprise incident queue, and review task queue now share
    `authorizeWorkerSessionForRoute` or the equivalent
    `authorizeWorkerSessionForAnyRoute` after PostgreSQL tenant RLS setup and
    before tenant-scoped read SQL.
  - Added a service-health negative test for
    `GET /api/enterprise/service-health` proving exhausted PostgreSQL route
    quota returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`,
    closes the client, and never reaches `record_type = 'service_health_check'`
    SQL. The Cloudflare API Worker verifier now extracts the operational read
    helper family and fails unless each helper calls the shared route
    authorization/quota helper.
  - Added service-health revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `service_health_check` SQL.
    The Cloudflare API Worker verifier now requires these behavior test names
    and still runs the Worker vitest suite instead of relying on string presence
    alone.
  - Added continuity revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `continuity_backup`, or `restore_drill` SQL. The Cloudflare API Worker
    verifier now requires these behavior test names while still running the
    Worker vitest suite.
  - Added support-SLA revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission` or
    `support_case` SQL. The Cloudflare API Worker verifier now requires these
    behavior test names while still running the Worker vitest suite.
  - Added accessibility revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission` or
    `accessibility_artifact` SQL. The Cloudflare API Worker verifier now
    requires these behavior test names while still running the Worker vitest
    suite.
  - Refactored the first operational-read transaction wrapper group:
    service-health, continuity, support-SLA, accessibility, legal/privacy,
    audit-log, and audit-log-integrity now share `withWorkerPostgresTransaction`
    instead of carrying seven copied transaction lifecycle blocks. Route
    authorization, tenant RLS `set_config`, and SQL ordering stay in each
    route function. The Cloudflare API Worker verifier now requires these
    seven functions to use the helper and rejects reintroduced local lifecycle
    copies in their bodies.
  - Extended operational-read transaction helper coverage to 15 wrappers:
    procurement readiness, SSO readiness, IdP directory readiness, trust
    evidence, LMS sync queue, launch work-order queue, incident queue, and
    review task queue now share the same helper while keeping route-local
    session proof, tenant RLS `set_config`, permission authorization, and
    protected SQL ordering in place. The verifier rejects local transaction
    lifecycle copies across all 15 helper-covered functions.
  - Extended read-model transaction helper coverage to 23 wrappers:
    AI safety evaluation summary, AI evaluation regression report, AI policy
    decisions, curriculum coverage, risk register, progress analytics, student
    assignments, and template lineage now share the same helper while keeping
    route-local session proof, tenant RLS `set_config`, permission
    authorization, object/scope checks, student read audit persistence, and
    protected SQL ordering in place. The verifier rejects local transaction
    lifecycle copies across all 23 helper-covered functions.
  - Added progress-analytics revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`, classroom,
    student, assignment, submission, or curriculum-standard SQL. The
    Cloudflare API Worker verifier now requires these behavior test names while
    still running the Worker vitest suite.
  - Added analytics revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission` and
    `analytics_snapshot` SQL. The Cloudflare API Worker verifier now requires
    these behavior test names while still running the Worker vitest suite.
  - Added risk-register revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`, tenant
    profile, operational risk, and AI safety risk SQL. The Cloudflare API
    Worker verifier now requires these behavior test names while still running
    the Worker vitest suite.
  - Added implementation-readiness revoked/spoofed credential behavior
    coverage: PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `launch_readiness`, or payload digest SQL. The Cloudflare API Worker
    verifier now requires these behavior test names while still running the
    Worker vitest suite.
  - Latest local-safe verification for the implementation-readiness
    revoked/spoofed slice: focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    932/932, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Added launch-evidence revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`, tenant
    profile, `launch_readiness`, operational evidence, or audit SQL. The
    Cloudflare API Worker verifier now requires these behavior test names while
    still running the Worker vitest suite.
  - Latest local-safe verification for the launch-evidence revoked/spoofed
    slice: focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    934/934, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the progress-analytics revoked/spoofed
    slice: focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    936/936, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the support-SLA revoked/spoofed slice:
    focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    938/938, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the continuity revoked/spoofed slice:
    focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    940/940, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the accessibility revoked/spoofed slice:
    focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    942/942, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the operational-read transaction helper
    refactor: focused Worker route tests passed 5/5,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    942/942, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the operational-read transaction helper
    expansion: focused Worker route tests passed 18/18,
    `cloudflare/api-worker.test.ts` passed 936/936,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the read-model transaction helper
    expansion: focused Worker route tests passed 34/34,
    `cloudflare/api-worker.test.ts` passed 936/936,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Latest local-safe verification for the risk-register revoked/spoofed slice:
    focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    930/930, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, `git diff --check`, and
    `npm run verify:enterprise-continuity-ledger` passed. No Cloudflare remote
    resource, Clerk resource, KMS resource, or managed PostgreSQL smoke was
    touched by this slice.
  - Verified with focused service-health rate-limit test 1/1, full
    `cloudflare/api-worker.test.ts` 915/915,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Latest local-safe verification for the analytics revoked/spoofed slice:
    focused auth-negative tests passed 2/2,
    `npm run verify:cloudflare-api-worker` passed 9/9 with Worker behavior tests
    928/928, `npm run typecheck`, `npm run lint`,
    `npm run verify:enterprise-route-auth`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Latest local-safe verification for the revoked/spoofed service-health slice:
    focused auth-negative tests passed 2/2, `npm run verify:cloudflare-api-worker`
    passed 9/9 with Worker behavior tests 924/924, `npm run typecheck`,
    `npm run lint`, `npm run verify:enterprise-route-auth`, and
    `git diff --check` passed. `npm run verify:enterprise-database-completion`
    was intentionally stopped when it entered the `DATABASE_URL`-backed
    `test:e2e:enterprise-ui:postgres` smoke against the managed DigitalOcean
    host; do not use that interrupted run as completion evidence. No Cloudflare
    remote resource, Clerk resource, or KMS resource was touched.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    risk remediation plan write helper in `eff662a`: this helper now shares
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before tenant-profile locks, risk-register reads, active notification
    locks, operational-record writes, or sealed audit SQL.
  - Added a risk remediation plan negative test for
    `POST /api/enterprise/risk-register/remediation-plan` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls
    back, skips `COMMIT`, and never reaches tenant `FOR UPDATE`, risk
    operational reads, active notification `FOR UPDATE OF records`,
    operational-record writes, or audit SQL. The Cloudflare API Worker verifier
    now extracts the risk remediation helper body and fails unless it calls the
    shared route authorization/quota helper.
  - Verified with focused risk remediation tests 5/5, full
    `cloudflare/api-worker.test.ts` 914/914,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across
    curriculum standard create/update write helpers in `a6b49e8`: these helpers
    now share `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup
    and before duplicate standard checks, curriculum standard locks,
    operational-record writes, or sealed audit SQL.
  - Added a curriculum standard creation negative test for
    `POST /api/enterprise/curriculum/standards` proving exhausted PostgreSQL
    route quota returns `429 worker_rate_limit_exceeded`, rolls back, skips
    `COMMIT`, and never reaches duplicate-code, operational-record, or audit
    SQL. The Cloudflare API Worker verifier now extracts the curriculum
    standard helper bodies and fails unless each calls the shared route
    authorization/quota helper.
  - Verified with focused curriculum standard tests 16/16, full
    `cloudflare/api-worker.test.ts` 913/913,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across launch
    approval work-order creation, tenant launch activation, tenant launch
    sign-off, and district launch unit actions in `87bd3bd`: these helpers now
    share `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup
    and before launch evidence reads, launch work-order locks, tenant activation
    locks, customer-success lifecycle writes, district unit locks/status
    updates, operational-record writes, or sealed audit SQL.
  - Added a launch approval work-order negative test for
    `POST /api/enterprise/implementation/launch-approval/work-orders` proving
    exhausted PostgreSQL route quota returns `429 worker_rate_limit_exceeded`,
    rolls back, skips `COMMIT`, opens no snapshot response client, and never
    reaches launch evidence, launch work-order, operational-record, or audit
    SQL. The Cloudflare API Worker verifier now extracts the launch
    approval/activation helper bodies and fails unless each calls the shared
    route authorization/quota helper.
  - Verified with focused launch approval work-order tests 4/4, focused tenant
    launch tests 10/10, focused district launch unit action tests 3/3, full
    `cloudflare/api-worker.test.ts` 912/912,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across AI
    safety hardening and IdP directory readiness hardening write helpers in
    `0c445ff`: these helpers now share `authorizeWorkerSessionForRoute` after
    PostgreSQL tenant RLS setup and before AI safety evaluation locks/updates,
    evidence hydration, IdP tenant settings locks, staff locks,
    operational-record writes, or sealed audit SQL.
  - Added negative tests for
    `POST /api/enterprise/security/ai-safety-hardening` and
    `POST /api/enterprise/security/idp-directory-hardening` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls
    back, skips `COMMIT`, opens no snapshot response client, and never reaches
    AI safety evaluation update/evidence SQL, IdP tenant settings/staff SQL,
    `enterprise_operational_records`, or `enterprise_audit_log`. The
    Cloudflare API Worker verifier now extracts the AI/IdP security hardening
    helper bodies and fails unless each calls the shared route
    authorization/quota helper.
  - Verified with focused AI safety hardening tests 7/7, focused IdP directory
    hardening tests 7/7, full `cloudflare/api-worker.test.ts` 911/911,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across tenant
    plan, organization unit create/update, school branding, workspace mode,
    tenant export policy, and launch operations policy write helpers in
    `806e3ea`: these helpers now share `authorizeWorkerSessionForRoute` after
    PostgreSQL tenant RLS setup and before tenant plan `FOR UPDATE`, live usage
    checks, organization-unit parent/admin/usage checks, branding/workspace
    metadata writes, export/launch policy updates, or sealed audit SQL.
  - Added a tenant plan negative test for
    `PATCH /api/enterprise/billing/plan` proving exhausted PostgreSQL route
    quota returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`,
    and never reaches tenant plan `FOR UPDATE`, live usage SQL,
    `UPDATE enterprise_tenants`, or `enterprise_audit_log`. The Cloudflare API
    Worker verifier now extracts the tenant/admin settings helper bodies and
    fails unless each calls the shared route authorization/quota helper.
  - Verified with focused tenant plan tests 10/10, full
    `cloudflare/api-worker.test.ts` 909/909,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across SSO
    configuration, SSO readiness hardening, SSO claim mapping upsert, SSO
    claims evaluation, and tenant security policy write helpers in `5ff53c9`:
    these helpers now share `authorizeWorkerSessionForRoute` after PostgreSQL
    tenant RLS setup and before tenant settings `FOR UPDATE`, SSO/security
    policy updates, SSO claim-mapping operational writes, claims-evaluation
    audit writes, or sealed audit SQL.
  - Added an SSO configuration negative test for `PATCH /api/enterprise/sso`
    proving exhausted PostgreSQL route quota returns `429
    worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and never reaches
    tenant settings `SELECT settings`, `UPDATE enterprise_tenants`, or
    `enterprise_audit_log`. The Cloudflare API Worker verifier now extracts
    the SSO/security settings helper bodies and fails unless each calls the
    shared route authorization/quota helper.
  - Verified with focused SSO tests 35/35, full
    `cloudflare/api-worker.test.ts` 908/908,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across launch
    readiness, launch approval, adoption readiness, renewal readiness, and
    policy readiness hardening helpers in `f3b0bb2`: these helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before readiness checklist locks, approval/task reads, billing activation
    writes, adoption/renewal child writes, policy-remediation work-order writes,
    operational records, or sealed audit SQL.
  - Added a launch readiness hardening negative test for `POST
    /api/enterprise/implementation/launch-readiness-hardening` proving
    exhausted PostgreSQL route quota returns `429 worker_rate_limit_exceeded`,
    rolls back, skips `COMMIT`, opens no snapshot response client, and never
    reaches implementation checklist SQL, pending approval SQL, tenant billing
    update, `enterprise_operational_records`, or `enterprise_audit_log`. The
    Cloudflare API Worker verifier now extracts the readiness hardening helper
    bodies and fails unless each calls the shared route authorization/quota
    helper.
  - Verified with focused launch readiness hardening tests 4/4, full
    `cloudflare/api-worker.test.ts` 907/907,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across tenant
    health review, customer success milestone update, and compliance policy
    update helpers in `772f9fc`: these helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before tenant-health locks, customer-success plan locks, compliance policy
    locks, organization-unit scope checks, operational writes, or sealed audit
    SQL.
  - Added a compliance policy negative test for
    `PATCH /api/enterprise/compliance/policies/:id` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls
    back, skips `COMMIT`, and never reaches compliance-policy `FOR UPDATE`,
    organization-unit scope count, `enterprise_operational_records`, or
    `enterprise_audit_log`. The Cloudflare API Worker verifier now extracts the
    tenant/customer/compliance helper bodies and fails unless each calls the
    shared route authorization/quota helper.
  - Verified with focused compliance policy tests 10/10, full
    `cloudflare/api-worker.test.ts` 906/906,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    session revoke lifecycle in `4a17c98`: `revokeEnterpriseSessionInPostgres`
    now shares `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS
    setup and before target session row locks, revoke updates, latest audit hash
    locks, or sealed audit SQL.
  - Added a session revoke negative test for
    `POST /api/enterprise/sessions/:id/revoke` proving exhausted PostgreSQL
    route quota returns `429 worker_rate_limit_exceeded`, rolls back, skips
    `COMMIT`, and never reaches the target session `FOR UPDATE`, `UPDATE
    enterprise_sessions`, or `enterprise_audit_log`. The Cloudflare API Worker
    verifier now extracts the session revoke helper body and fails unless it
    calls the shared route authorization/quota helper.
  - Verified with focused session revoke tests 4/4, full
    `cloudflare/api-worker.test.ts` 905/905,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across direct
    IdP directory sync runs, sync job upserts, sync job runs, and sync event
    retries in `b3e7a30`: these user-triggered helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before IdP job locks, sync run writes, event lifecycle writes, staff/session
    mutation, encrypted webhook secret persistence, operational records, or
    audit SQL. The HMAC/replay-protected webhook receiver remains a separate
    machine-auth path outside this user-session quota slice.
  - Added an IdP sync job negative test for
    `POST /api/enterprise/security/idp-directory-sync/jobs` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls back,
    skips `COMMIT`, opens no snapshot response client, and never reaches
    `idp_directory_sync_job` rows,
    `enterprise_idp_directory_webhook_secrets`,
    `enterprise_operational_records`, or `enterprise_audit_log`. The Cloudflare
    API Worker verifier now extracts the selected IdP directory helper bodies
    and fails unless each calls the shared route authorization/quota helper.
  - Verified with focused IdP directory sync tests 18/18, full
    `cloudflare/api-worker.test.ts` 904/904,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across roster
    import issue status updates, roster sync job upserts/runs, direct roster
    imports, admin notification status updates, and implementation checklist
    status updates in `5b7f293`: these helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before roster job locks, roster entity writes, snapshot response hydration,
    admin notification reads/writes, implementation-checklist reads/writes,
    operational records, or audit SQL.
  - Added a roster sync job negative test for
    `POST /api/enterprise/roster/sync-jobs` proving exhausted PostgreSQL route
    quota returns `429 worker_rate_limit_exceeded`, rolls back, opens no
    snapshot response client, skips `COMMIT`, and never reaches roster sync job
    rows, `enterprise_operational_records`, or `enterprise_audit_log`. The
    Cloudflare API Worker verifier now extracts the selected
    roster/admin/implementation helper bodies and fails unless each calls the
    shared route authorization/quota helper.
  - Verified with focused roster sync job tests 11/11, full
    `cloudflare/api-worker.test.ts` 903/903,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    launch work-order update, SLA review, and SLA monitor write family in
    `f829ae1`: launch work-order updates, launch work-order SLA reviews, and
    launch SLA monitor runs now share `authorizeWorkerSessionForRoute` after
    PostgreSQL tenant RLS setup and before launch work-order reads, owner
    lookup, organization-unit resolution, SLA operational writes, monitor
    digest writes, policy-violation resolution, or audit SQL.
  - Added a launch work-order update negative test for
    `PATCH /api/enterprise/launch-work-orders/:id` proving exhausted PostgreSQL
    route quota returns `429 worker_rate_limit_exceeded`, rolls back, skips
    `COMMIT`, and never reaches launch-work-order operational records, owner
    lookup, `enterprise_users`, `enterprise_operational_records`, or
    `enterprise_audit_log`. The Cloudflare API Worker verifier now extracts
    the selected launch work-order helper bodies and fails unless each calls the
    shared route authorization/quota helper.
  - Verified with focused launch work-order update tests 5/5, full
    `cloudflare/api-worker.test.ts` 902/902,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    policy violation status/acknowledgement and remediation work-order family
    in `9478816`: policy violation status updates, acknowledgements, and policy
    violation work-order creation now share `authorizeWorkerSessionForRoute`
    after PostgreSQL tenant RLS setup and before policy violation locks, launch
    policy reads, organization-unit/work-order reads, snapshot hydration,
    operational records, or audit SQL.
  - Added a policy-violation work-order negative test for
    `POST /api/enterprise/compliance/violations/work-orders` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls back,
    opens no snapshot response client, skips `COMMIT`, and never reaches
    organization-unit, policy-violation, launch-work-order,
    `enterprise_operational_records`, or `enterprise_audit_log` SQL. The
    Cloudflare API Worker verifier now extracts the selected policy violation
    helper bodies and fails unless each calls the shared route
    authorization/quota helper.
  - Verified with focused policy violation work-order tests 4/4, full
    `cloudflare/api-worker.test.ts` 901/901,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    incident create/update write family in `94cc8d1`: incident creation and
    incident update now share `authorizeWorkerSessionForRoute` after PostgreSQL
    tenant RLS setup and before owner lookup, notification/work-order/incident
    operational writes, incident queue rebuilds, or audit SQL.
  - Added an incident-create negative test for
    `POST /api/enterprise/incidents` proving exhausted PostgreSQL route quota
    returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and
    never reaches owner lookup, organization-unit/work-order scope SQL,
    `enterprise_operational_records`, or `enterprise_audit_log`. The Cloudflare
    API Worker verifier now extracts the selected incident helper bodies and
    fails unless each calls the shared route authorization/quota helper.
  - Verified with focused incident create tests 5/5, full
    `cloudflare/api-worker.test.ts` 900/900,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added incident-create revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`, owner
    lookup, organization-unit/work-order resolution, `enterprise_incident`
    operational reads/writes, operational-record writes, or audit SQL.
  - Latest local-safe verification for the incident-create revoked/spoofed
    slice: focused incident create tests passed 7/7,
    `cloudflare/api-worker.test.ts` passed 966/966,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    approval and session policy exception write family in `27f5dd8`: approval
    submissions/status reviews and privileged session policy exception
    approval/status reviews now share `authorizeWorkerSessionForRoute` after
    PostgreSQL tenant RLS setup and before policy decisions, approval/review
    task writes, privileged-session exception records, operational records, or
    audit SQL.
  - Added an approval-submission negative test for
    `POST /api/enterprise/approvals` proving exhausted PostgreSQL route quota
    returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and
    never reaches `enterprise_policy_decisions`,
    `enterprise_operational_records`, or `enterprise_audit_log`. The Cloudflare
    API Worker verifier now extracts the selected approval/session-policy
    helper bodies and fails unless each calls the shared route
    authorization/quota helper.
  - Verified with focused approval submission tests 6/6, full
    `cloudflare/api-worker.test.ts` 899/899,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added approval-submission revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `enterprise_policy_decisions`, `enterprise_operational_records`, or audit
    SQL.
  - Latest local-safe verification for the approval-submission revoked/spoofed
    slice: focused approval submission tests passed 7/7,
    `cloudflare/api-worker.test.ts` passed 968/968,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    data-governance and report export write family in `040570f`: data retention
    runs, data exports, report exports, data-subject request creation/status, and
    data-governance readiness hardening now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before privacy scope checks, export/report operational writes, subject
    request writes, readiness hardening, or audit SQL.
  - Added a data-export negative test for
    `POST /api/enterprise/data-governance/exports` proving exhausted PostgreSQL
    route quota returns `429 worker_rate_limit_exceeded`, rolls back, skips
    `COMMIT`, and never reaches data-export scope SQL,
    `enterprise_operational_records`, or `enterprise_audit_log`. The Cloudflare
    API Worker verifier now extracts the selected data-governance/report export
    helper bodies and fails unless each calls the shared route
    authorization/quota helper.
  - Verified with focused data export tests 9/9, full
    `cloudflare/api-worker.test.ts` 898/898,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added data-export revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `data_export_student_for_scope`, `data_export_students_record_count`,
    `enterprise_operational_records`, or audit SQL.
  - Latest local-safe verification for the data-export revoked/spoofed slice:
    focused data export creation tests passed 10/10,
    `cloudflare/api-worker.test.ts` passed 970/970,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    identity and access-control write family in `65caaa4`: invitation create
    and revoke, teacher-seat creation, classroom creation, student creation,
    access-review create/complete/hardening, user role updates, user
    deprovisioning, and role-permission updates now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before staff, role, invitation, classroom, student, access-review,
    deprovisioning, operational, or audit SQL. SSO session creation and
    invitation acceptance remain intentionally outside this existing-session
    helper family because they are bootstrap/session-exchange flows.
  - Added an invitation-creation negative test for
    `POST /api/enterprise/invitations` proving exhausted PostgreSQL route quota
    returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and
    never reaches advisory locks, `enterprise_users`,
    `enterprise_user_roles`, `enterprise_invitations`, or
    `enterprise_audit_log`. The Cloudflare API Worker verifier now extracts
    the selected identity/access helper bodies and fails unless each calls the
    shared route authorization/quota helper.
  - Verified with focused invitation creation tests 7/7, full
    `cloudflare/api-worker.test.ts` 897/897,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added invitation-create revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `pg_advisory_xact_lock`, `enterprise_users`, `enterprise_user_roles`,
    `enterprise_invitations`, or audit SQL.
  - Latest local-safe verification for the invitation-create revoked/spoofed
    slice: focused invitation creation tests passed 10/10,
    `cloudflare/api-worker.test.ts` passed 972/972,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Added teacher-seat revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    `pg_advisory_xact_lock`, organization-unit/existing-teacher locks,
    plan-usage reads, `enterprise_users`, `enterprise_user_roles`, or audit SQL.
  - Latest local-safe verification for the teacher-seat revoked/spoofed slice:
    focused Worker teacher-seat creation tests passed 10/10,
    `cloudflare/api-worker.test.ts` passed 974/974,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Added classroom revoked/spoofed credential behavior coverage: PostgreSQL
    rows with `revoked_at` are rejected as `enterprise_session_invalid`,
    spoofed tenant/user/role headers cannot override the session proof tenant,
    both paths roll back without `COMMIT`, close the Hyperdrive client, and
    stop before `role_permission`, `classroom_create_teacher_for_update`,
    organization-unit locks, classroom persistence, or audit SQL.
  - Latest local-safe verification for the classroom revoked/spoofed slice:
    focused Worker classroom creation tests passed 11/11,
    `cloudflare/api-worker.test.ts` passed 976/976,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Added student revoked/spoofed credential behavior coverage: PostgreSQL rows
    with `revoked_at` are rejected as `enterprise_session_invalid`, spoofed
    tenant/user/role headers cannot override the session proof tenant, both
    paths roll back without `COMMIT`, close the Hyperdrive client, and stop
    before `role_permission`, `student_create_classroom_for_update`,
    organization-unit locks, plan-usage reads, active-assignment reads,
    `enterprise_users`, `enterprise_user_roles`, classroom-count updates, or
    audit SQL.
  - Latest local-safe verification for the student revoked/spoofed slice:
    focused Worker student creation tests passed 12/12,
    `cloudflare/api-worker.test.ts` passed 978/978,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Added invitation-revoke revoked/spoofed credential behavior coverage:
    PostgreSQL rows with `revoked_at` are rejected as
    `enterprise_session_invalid`, spoofed tenant/user/role headers cannot
    override the session proof tenant, both paths roll back without `COMMIT`,
    close the Hyperdrive client, and stop before `role_permission`,
    invitation row locks, invitation status updates, or audit SQL.
  - Latest local-safe verification for the invitation-revoke revoked/spoofed
    slice: focused Worker invitation revocation tests passed 7/7,
    `cloudflare/api-worker.test.ts` passed 980/980,
    `npm run verify:cloudflare-api-worker` passed 9/9,
    `npm run verify:enterprise-route-auth` passed with 138 protected routes and
    no violations, `npm run typecheck`, `npm run lint`,
    `npm audit --audit-level=moderate`, and `git diff --check` passed. No
    Cloudflare remote resource, Clerk resource, KMS resource, or managed
    PostgreSQL smoke was touched by this slice.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    assignment write family in `1aab95b`: direct assignment creation, rubric
    upsert, delivery update, student submission, submission review, assignment
    LMS sync, LMS sync retry, and LMS readiness hardening helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before policy decisions, resource/assignment/submission writes,
    operational records, or audit SQL.
  - Added an assignment-creation negative test for
    `POST /api/enterprise/assignments` proving exhausted PostgreSQL route quota
    returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and
    never reaches `enterprise_policy_decisions`, `enterprise_resources`,
    `enterprise_assignments`, or `enterprise_audit_log`. The Cloudflare API
    Worker verifier now extracts the selected assignment write helper bodies
    and fails unless each calls the shared route authorization/quota helper.
  - Verified with focused assignment creation tests 8/8, full
    `cloudflare/api-worker.test.ts` 896/896,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    template write family in `f9cb20c`: template publish, governance update,
    use tracking, assignment creation, version creation, and rollback helpers
    now share `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS
    setup and before policy decisions, template/resource writes, operational
    records, or audit SQL.
  - Added a template-publish negative test for
    `POST /api/enterprise/templates` proving exhausted PostgreSQL route quota
    returns `429 worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and
    never reaches `enterprise_policy_decisions`,
    `enterprise_resource_templates`, or `enterprise_audit_log`. The Cloudflare
    API Worker verifier now extracts the selected template write helper bodies
    and fails unless each calls the shared route authorization/quota helper.
  - Verified with focused template publish tests 9/9, full
    `cloudflare/api-worker.test.ts` 895/895,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across a
    non-AI protected read-model route family in `fee0497`: curriculum coverage,
    risk register, analytics, implementation readiness, launch evidence,
    district launch console, renewal evidence, generated resources, and usage
    report helpers now share `authorizeWorkerSessionForRoute` after
    PostgreSQL tenant RLS setup and before tenant analytics, operational,
    launch, resource, usage, or evidence read SQL.
  - Added a non-AI read negative test for `GET /api/enterprise/analytics`
    proving exhausted PostgreSQL route quota returns `429
    worker_rate_limit_exceeded`, rolls back, skips `COMMIT`, and never reaches
    the tenant analytics read-model SQL. The Cloudflare API Worker verifier now
    extracts the selected non-AI read helper bodies and fails unless each calls
    the shared route authorization/quota helper.
  - Verified with focused analytics read tests 3/3, full
    `cloudflare/api-worker.test.ts` 894/894,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Generalized the Worker app-level PostgreSQL quota/auth helper across the
    AI route family in `2a8cf65`: AI safety/evaluation/policy/provider
    reads, AI generation jobs, media access/lifecycle, AI outbox
    read/claim/dispatch-result/retry, AI budget, model config, provider
    credential, and provider observability helpers now share
    `authorizeWorkerSessionForRoute` after PostgreSQL tenant RLS setup and
    before protected domain reads, locks, idempotency claims, budget writes,
    lifecycle updates, provider credential writes, or outbox state changes.
  - Added a write-path negative test for
    `POST /api/enterprise/ai/outbox-events/claim` proving exhausted
    PostgreSQL route quota returns `429 worker_rate_limit_exceeded`, rolls
    back, skips `COMMIT`, and never reaches the `FOR UPDATE SKIP LOCKED`
    outbox claim/update SQL. The Cloudflare API Worker verifier now extracts
    each listed AI helper body and fails unless it calls the shared route
    authorization/quota helper.
  - Verified with full `cloudflare/api-worker.test.ts` 893/893,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Extended the Worker app-level PostgreSQL quota proof beyond snapshot in
    `94b80d6`: `GET /api/enterprise/ai/operations-evidence` now stops before
    tenant evidence SQL, and `POST /api/enterprise/ai/jobs` now stops before
    idempotency, job, budget-ledger, provider-credential, or outbox writes when
    the verified tenant+actor route quota is exhausted.
  - New route-class tests force `WORKER_APP_RATE_LIMIT_REQUIRED=true` and
    `WORKER_APP_RATE_LIMIT_STORE=postgres`, assert `429
    worker_rate_limit_exceeded`, rollback, no `COMMIT`, and no protected domain
    SQL. The Cloudflare API Worker verifier now includes a
    `cloudflare-api-worker-rate-limit-route-boundary` check while still running
    the full Worker behavior suite.
  - Verified with focused route-rate-limit tests 2/2, full
    `cloudflare/api-worker.test.ts` 892/892,
    `npm run verify:cloudflare-api-worker` 8/8, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added the first Worker app-level auth-negative and PostgreSQL quota proof
    on the `/api/enterprise/snapshot` read-model route in `8842864`.
  - The snapshot route now uses `readEnterpriseSnapshotForWorkerResponse`
    instead of bypassing the shared wrapper, so DB-backed session authority,
    `enterprise.read` permission, the new `afterSessionAuthorized` hook, and
    snapshot hydration run in one ordered transaction boundary.
  - Worker quota enforcement uses `enterprise_rate_limit_counters` with a
    verified tenant+actor+`enterprise-api` route scope, an atomic
    `INSERT ... ON CONFLICT` counter, a bounded request-id correlation field,
    and fail-closed rollback if the PostgreSQL quota authority is unavailable.
  - Negative tests prove cross-tenant and expired Worker snapshot session
    proofs stop before snapshot table hydration, quota exhaustion returns
    `429 worker_rate_limit_exceeded`, and quota-store failure returns the
    generic Worker snapshot unavailable response without committing.
  - Verified with focused snapshot auth/rate-limit tests, full
    `cloudflare/api-worker.test.ts` 890/890,
    `npm run verify:cloudflare-api-worker` 7/7 with 896/896 behavior tests,
    `npm run verify:enterprise-production-config`, `npm run typecheck`,
    `npm run lint`, and `git diff --check`. No local/remote PostgreSQL command
    and no Cloudflare remote resource was run for this slice.
  - Order 6 remains in progress: the same auth-negative/quota proof must still
    be covered across the remaining non-risk-remediation,
    non-curriculum-standard, non-template, non-assignment,
    non-identity/access, non-data-governance/report-export,
    non-approval/session-policy-exception, non-incident, non-policy-violation,
    non-launch-work-order, non-launch-approval-operations,
    non-roster-operations, non-idp-directory, non-session-lifecycle,
    non-tenant-customer-compliance, non-readiness-hardening, non-sso-security,
    non-tenant-admin-settings, non-security-hardening non-AI Worker write and
    other route classes, then backed by live Clerk
    issuer/JWKS/audience/session exchange plus PostgreSQL `enterprise_sessions`
    authority evidence.

- Current Order 12 slice
  - Converted `verify:enterprise-admin-command-center-ui` away from Admin
    Command Center source-token checks plus generic E2E execution. The verifier
    now shares the enterprise UI smoke behavior helper, runs
    `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Admin Command Center browser run proves trust evidence export,
    `POST /api/enterprise/reports/exports`, incident creation through
    `POST /api/enterprise/incidents`, audit search field evidence,
    export-format/filter controls, success proof text, viewport, screenshot
    output, and clean console/network behavior.
  - Added focused negative contract coverage proving missing trust-export
    endpoint evidence, accessible admin command action evidence, audit search
    field evidence, mutation proof text, or screenshot evidence fails the
    verifier.
  - Verified with focused Admin Command Center, Compliance Policy, and District
    Launch UI contract tests, `npm run verify:enterprise-admin-command-center-ui`,
    `npm run typecheck`, `npm run lint`, and `git diff --check`. The first
    verifier attempt hit a transient Expo localhost connection refusal before
    the Admin case; the immediate retry passed and the final report proved
    Admin endpoint/action/field/proof/screenshot evidence.
  - Converted `verify:enterprise-compliance-policy-ui` away from Compliance
    Policy source-token checks plus generic E2E execution. The verifier now
    shares the enterprise UI smoke behavior helper, runs
    `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Compliance Policy browser run proves remediation queue controls,
    accessible policy status/effect/severity/approval controls, policy
    effective-date and change-summary field labels, `Save Policy` action
    evidence, PATCH hydration for
    `/api/enterprise/compliance/policies/policy_ai_generation_preflight`,
    success proof text, viewport, screenshot output, and clean console/network
    behavior.
  - Added focused negative contract coverage proving missing policy-save
    endpoint evidence, accessible action evidence, form field evidence,
    mutation proof text, or screenshot evidence fails the verifier.
  - Verified with focused Compliance Policy, District Launch, and Data
    Governance UI contract tests, `npm run verify:enterprise-compliance-policy-ui`,
    `npm run typecheck`, `npm run lint`, and `git diff --check`.

- Current Order 3 slice
  - Hardened the protected Cloudflare workflow so the production deployment job
    runs `npm run verify:enterprise:production-release` instead of the weaker
    local/static `npm run verify:enterprise` path before Cloudflare promotion
    evidence is built.
  - Updated the Cloudflare protected deployment contract and signed-artifact
    protected-release contract so this stricter production-release command is
    required and covered by focused tests.
  - Protected Cloudflare deployment evidence no longer accepts synthetic
    `worker_version_*` ids. Protected deployment and live-edge contracts now
    require Cloudflare-style UUID Worker version ids.
  - `build-cloudflare-protected-deployment-evidence.mjs` now fails closed
    unless `CLOUDFLARE_WORKER_VERSION_ID` is supplied by a real Cloudflare
    upload/status capture path; it no longer manufactures
    `worker_version_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}`.
  - The protected deployment file-evidence check now parses the captured
    Cloudflare status JSON and requires both the candidate Worker version id and
    previous rollback version id to appear in that artifact, not only a matching
    file digest.
  - Verified with focused Cloudflare protected/live-edge contract tests,
    `npm run verify:cloudflare-protected-deployment`, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added `scripts/deploy/resolve-cloudflare-worker-version-id.mjs` so the
    protected workflow resolves exactly one new Cloudflare Worker version from
    before/after `wrangler versions list --json` artifacts and exports
    `CLOUDFLARE_WORKER_VERSION_ID` through `$GITHUB_ENV`; ambiguous zero/multiple
    new-version cases fail closed.
  - Updated the protected Cloudflare workflow to run a preflight dry-run, capture
    Worker versions before upload, perform a real protected `wrangler versions
    upload`, capture Worker versions after upload, resolve the uploaded version
    id, deploy that version with `wrangler versions deploy
    "$CLOUDFLARE_WORKER_VERSION_ID@100"`, and then capture deployment status.
  - Added version-capture artifacts to the protected deployment evidence packet:
    `work/cloudflare-worker-version-capture.json`,
    `work/cloudflare-worker-versions-before.json`, and
    `work/cloudflare-worker-versions-after.json`.
  - Verified the workflow/resolver slice with focused Cloudflare protected,
    live-edge, and version-capture tests, `npm run
    verify:cloudflare-protected-deployment`, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.
  - Added `npm run verify:cloudflare-protected-deployment:env` as the
    current-environment gate. This mode forces protected deployment evidence to
    be required even when local environment variables are absent, so production
    release paths cannot pass with a skipped manifest.
  - Updated the protected Cloudflare workflow to run
    `verify:cloudflare-protected-deployment:env` after evidence generation.
    Local/static `verify:cloudflare-protected-deployment` still checks package
    and CI wiring, while the `:env` variant fails closed until
    `CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH` points at a valid manifest.
  - Verified fail-closed behavior locally: `npm run
    verify:cloudflare-protected-deployment:env` returned `ok:false` with
    zero skipped checks and failed on the missing evidence path/manifest, while
    focused Cloudflare tests, static verifier, typecheck, lint, and
    `git diff --check` passed.
  - Bound the protected deployment manifest to
    `work/cloudflare-worker-version-capture.json` through
    `workerVersion.versionCaptureJson`. The verifier now checks both the file
    digest and the captured `versionId` against the manifest Worker version, so
    a stale or unrelated version-capture artifact cannot satisfy the protected
    deployment evidence gate.
  - Verified the version-capture manifest binding with focused Cloudflare tests,
    `npm run verify:cloudflare-protected-deployment`, `npm run typecheck`,
    `npm run lint`, and `git diff --check`.

- Current Order 8 slice
  - Converted `verify:enterprise-http-security-headers` from source-token-only
    evidence to a behavior-backed gate. The verifier now runs the focused
    `enterpriseHttpSecurityHeadersContract.test.ts` suite and records a
    secret-free runtime behavior artifact before the HTTP security headers
    report can pass.
  - Added runtime assertions for the actual Express security-header middleware
    and the Cloudflare edge router `fetch` response, while keeping source checks
    as wiring/inventory coverage.
  - Converted `verify:cloudflare-api-worker` away from test-source fragment
    evidence. The verifier now runs `cloudflare/api-worker.test.ts` and
    `cloudflare/api-worker/aiOutboxQueue.test.ts`, records
    `work/cloudflare-api-worker-vitest-report.json`, and fails unless the
    runtime Worker behavior suite passes. The latest local-safe run passed 2/2
    files and 892/892 tests.
  - Converted `verify:cloudflare-deployment` away from edge preview smoke source
    evidence. The verifier now runs `cloudflare/edge-router.test.ts` and
    `npm run smoke:cloudflare-edge-preview` plus
    `npm run smoke:cloudflare-api-worker-preview` plus
    `npm run smoke:cloudflare-api-worker-http-harness`, records
    `work/cloudflare-deployment-behavior-report.json`, and fails unless
    edge-router behavior passes, edge-preview smoke passes, and API Worker
    preview plus HTTP harness smoke pass.
  - Converted `verify:enterprise-route-auth` from route-inventory-only evidence
    into a behavior-backed gate. The verifier still counts protected API routes,
    permission gates, auth-context bootstrap routes, and signed webhooks, but it
    now also runs `npm run smoke:enterprise-route-auth-boundary`, writes
    `work/enterprise-route-auth-boundary-report.json`, redacts raw session
    material, and fails unless strict signed-session denial/success paths match
    the expected 401/400/200 behavior.
  - Converted `verify:enterprise-observability-privacy` from source/static
    evidence into a behavior-backed gate. The verifier now runs request-log
    privacy, production metrics-access, and readiness-redaction tests, writes
    `work/enterprise-observability-privacy-behavior-report.json`, redacts
    captured behavior output, and fails unless 3/3 behavior files and 11/11
    tests pass.
  - Converted `verify:enterprise-access-control-ui` away from Access Control
    source-token and E2E-script string checks. The verifier now runs
    `npm run test:e2e:enterprise-ui`, reads the generated
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Access Control browser run proves expected API hydration, review
    text assertions, viewport, screenshot output, and clean console/network
    behavior.
  - Converted `verify:enterprise-security-settings-ui` away from Security
    Settings screen-token and E2E-script string checks. The verifier now shares
    the enterprise UI smoke behavior helper, runs `npm run test:e2e:enterprise-ui`,
    consumes `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails
    unless the desktop Security Settings browser run proves SSO/IdP/policy text,
    four expected API endpoints, viewport, screenshot output, clean
    console/network behavior, and forbidden webhook secret preview text absence.
  - Converted `verify:enterprise-roster-management-ui` away from Roster
    Management screen-token and E2E-script string checks. The verifier now shares
    the enterprise UI smoke behavior helper, runs
    `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Roster browser run proves audit/snapshot API hydration, scheduled
    sync/import/deprovision text, viewport, screenshot output, clean
    console/network behavior, and real import interaction evidence. The E2E
    smoke clicks the dry-run and apply import controls through accessible button
    names, uses separate idempotency keys for dry-run/apply payloads, and proves
    `Latest import`, `Idempotency key`, and `Payload hash` appear after runtime
    mutation flow before the verifier can pass.
  - Converted `verify:enterprise-assignment-management-ui` away from Assignment
    Management screen-token and E2E-script string checks. The verifier now shares
    the enterprise UI smoke behavior helper, runs
    `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Assignment browser run proves LMS sync/snapshot API hydration,
    submission review, LMS sync, assignment queue, rubric/standards text,
    viewport, screenshot output, clean console/network behavior, and accessible
    action evidence for review submission, retry LMS sync, attach rubric, sync
    assignment, and close assignment controls.
  - Converted `verify:enterprise-data-governance-ui` away from Data Governance
    screen-token and page-open evidence. The verifier now shares the enterprise
    UI smoke behavior helper, runs `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Data Governance browser run proves audit/snapshot plus export,
    retention, and DSR POST hydration, governance text assertions, viewport,
    screenshot output, clean console/network behavior, accessible data export,
    retention dry-run, DSR creation, scope/format/status controls, DSR form
    field labels, and runtime success proof text.
  - Converted `verify:enterprise-reports-ui` away from Reports screen-token and
    E2E-script string evidence. The verifier now shares the enterprise UI smoke
    behavior helper, runs `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Reports browser run proves audit-log/report API hydration,
    report/renewal/export text assertions, viewport, screenshot output, clean
    console/network behavior, accessible report-type/export-format controls,
    Audit Activity JSON export creation, renewal evidence export creation, POST
    hydration for `/api/enterprise/reports/exports`, and runtime success proof
    text.
  - Converted `verify:enterprise-billing-ui` away from Billing screen-token and
    E2E-script string evidence. The verifier now shares the enterprise UI smoke
    behavior helper, runs `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Billing browser run proves snapshot plus billing-plan PATCH
    hydration, contract/capacity/limit-event text assertions, viewport,
    screenshot output, clean console/network behavior, accessible plan/status
    controls, billing owner/renewal/teacher-seat/student-seat fields, billing
    plan save action, and runtime success proof text.
  - Converted `verify:enterprise-cross-workflow-ui` away from cross-workflow
    E2E script source-token checks. The E2E sweep writes canonical
    `work/e2e/enterprise-ui-cross-workflow-report.json`; the verifier consumes
    that runtime artifact and fails unless responsive assignment and data
    governance controls, reports and billing network-recovery keyboard paths,
    injected-failure responses, endpoint hydration, screenshot output, and
    clean console/network behavior are present.
  - Converted `verify:enterprise-role-journey-ui` away from role-journey
    persona/route/API/screenshot source-token checks. The E2E sweep writes
    canonical `work/e2e/enterprise-role-journey-report.json`; the verifier
    consumes that runtime artifact and fails unless launch-owner, teacher,
    school-admin, and district-admin journeys prove required route visits, QA
    URLs, page text assertions, endpoint hydration, screenshot output, and
    clean console/network behavior.
  - Converted `verify:enterprise-session-tenant-operation-ui` away from
    session/tenant/operation sweep-execution and source-adjacent evidence. The
    E2E sweep writes canonical
    `work/e2e/enterprise-session-tenant-operation-report.json`; the verifier
    consumes that runtime artifact and fails unless session bootstrap recovery,
    production SSO handoff, mobile expired-session recovery, SSO callback
    exchange/spoof resistance, step-up/access-review handoff, policy-exception
    expiry review, cross-tenant denial, tenant-scoped workspace switching,
    timeout policy tuning, long-operation state, long-operation cancellation,
    endpoint/auth-denial evidence, tenant-header cleanliness, non-empty
    screenshots, and clean console/network behavior are present.
  - Converted `verify:enterprise-district-launch-ui` away from District Launch
    source-token and E2E-script string checks. The verifier now shares the
    enterprise UI smoke behavior helper, runs `npm run test:e2e:enterprise-ui`,
    consumes `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails
    unless the desktop District Launch browser run proves queue controls,
    unique accessible work-order actions, the launch work-order `Start`
    mutation, PATCH endpoint hydration, success proof text, viewport,
    screenshot output, and clean console/network behavior.
  - Converted `verify:enterprise-compliance-policy-ui` away from Compliance
    Policy source-token checks plus generic E2E execution. The verifier now
    shares the enterprise UI smoke behavior helper, runs
    `npm run test:e2e:enterprise-ui`, consumes
    `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
    desktop Compliance Policy browser run proves remediation queue controls,
    accessible policy controls, policy effective-date/change-summary fields,
    `Save Policy` action evidence, PATCH endpoint hydration, success proof
    text, viewport, screenshot output, and clean console/network behavior.
  - Verified with focused HTTP security headers tests and
    `npm run verify:enterprise-http-security-headers`, plus
    `npm run verify:cloudflare-api-worker`,
    `npm run verify:cloudflare-deployment`, focused route-auth tests,
    `npm run verify:enterprise-route-auth`,
    `npm run verify:enterprise-observability-privacy`, the focused Access
    Control UI contract test, `npm run verify:enterprise-access-control-ui`,
    the focused Security Settings UI contract test,
    `npm run verify:enterprise-security-settings-ui`, the focused Roster
    Management UI contract test, `npm run verify:enterprise-roster-management-ui`,
    the focused Assignment Management UI contract test,
    `npm run verify:enterprise-assignment-management-ui`,
    the focused Data Governance UI contract test,
    `npm run verify:enterprise-data-governance-ui`,
    the focused Reports UI contract test,
    `npm run verify:enterprise-reports-ui`,
    the focused Billing UI contract test,
    `npm run verify:enterprise-billing-ui`,
    the focused Cross-workflow UI contract test,
    `npm run verify:enterprise-cross-workflow-ui`,
    the focused Role Journey UI contract test,
    `npm run verify:enterprise-role-journey-ui`,
    the focused Session/Tenant Operation UI contract test,
    `npm run verify:enterprise-session-tenant-operation-ui`,
    the focused District Launch UI contract test,
    `npm run verify:enterprise-district-launch-ui`,
    the focused Compliance Policy UI contract test,
    `npm run verify:enterprise-compliance-policy-ui`,
    `npm run typecheck`, `npm run lint`, and wrapper-backed
    `node scripts/dev/run-with-env-file.mjs -- npm run verify:enterprise-database-completion`.

- `1d92ed4 fix: harden logical restore drill evidence`
  - Fixed the live restore drill path so local `pg_restore` receives the dump
    file as an explicit argument instead of a stdin stream that can trigger
    `EPIPE`; Docker-based drills keep stdin streaming for container path
    compatibility.
  - Removed the incorrect `CREATE DATABASE ... OWNER digentra_restore` flow.
    The restore admin now creates the disposable database, revokes public
    access, grants `digentra_restore` only disposable DB/schema create access,
    and grants `digentra_backup` read-only evidence access to that same
    disposable database.
  - Split restore evidence by role: backup-role reads prove row counts,
    migration checksum parity, tenant sample integrity, and backup RLS policy;
    restore-role app smoke sets `app.tenant_id` and proves tenant-context reads
    through forced RLS.
  - Verified against the managed DigitalOcean PostgreSQL database using the
    encrypted manifest
    `work/database-restore-drills/backups/digentra-classroom-2026-06-30T05-59-17-390Z.manifest.json`:
    restore drill `work/database-restore-drills/digentra_restore_drill_mr09alk6_a9ncdyk7.manifest.json`
    returned `ok:true`, dropped the disposable database, matched 114/114
    migration checksums, validated 25 RLS tables, restored 28 enterprise
    tables, passed tenant sample/app smoke, and measured RTO at 1.57 minutes
    against the 30 minute target.
  - Archived database operations evidence with
    `npm run db:archive-ops-evidence`; backup id
    `db_backup_9b3d7fb8aabab897` and restore drill id
    `db_restore_8d98397783092cb1` were written to the operational ledger.
  - Promotion evidence now accepts the encrypted backup and restore drill
    artifacts, but remains fail-closed on provider recovery evidence because
    `ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON` is not configured and
    the DigitalOcean API evidence available through `doctl databases backups`
    only proves daily provider backups, not a fresh <=15 minute
    latest-restorable-time/PITR objective. Do not fake this field.

- Current working slice after `234af97`
  - Database completion now passes under the managed PostgreSQL `.env` run:
    `npm run verify:enterprise-database-completion` returned 992/992 checks
    passed, including PostgreSQL UI read-model smoke, mobile release behavior,
    outbox signing, Cloudflare API Worker, route-auth, and read-model
    cross-tenant behavior.
  - Fixed the mobile release behavior test fixture so production API/Clerk
    boundary tests are isolated from local `.env` mobile variant values.
  - Updated read-model authority test names and SQL assertions to pin the
    tenant-scoped join evidence that completion expects.
  - Updated the outbox signing verifier so the database-completion wiring check
    follows the current `databaseCompletionPackageScriptEvidence` indirection.

- `234af97 fix: reconcile idp webhook secret grants`
  - Added migration `114_idp_directory_webhook_secret_grant_reconciliation.sql`
    so `enterprise_idp_directory_webhook_secrets` has forced RLS, the backup
    select policy, and the explicit backup grant expected by live role-drift
    checks.
  - Updated the runtime grant matrix to recognize intentional app-role
    `SELECT`/`INSERT`/`UPDATE` access for encrypted IdP directory webhook secret
    authority rows.
  - Verified against the managed DigitalOcean PostgreSQL database with
    `npm run db:verify:live` through the env wrapper: 79/79 checks passed,
    114 migrations observed, live database `digentra_classroom`, runtime user
    `digentra_app`, restore drill and import idempotency included.

- `969c685 test: require clerk auth in production config`
  - Production config now requires `ENTERPRISE_AUTH_PROVIDER=clerk`.
  - Clerk issuer, JWKS, JWT audience, server secret, webhook secret, and live
    publishable key are required by production gates.
  - Clerk JWT is external identity proof only; PostgreSQL
    `enterprise_sessions` remains runtime session authority.
  - Product owner confirmed the Clerk subscription is active on 2026-06-30, so
    provider selection/procurement is no longer the blocker. Remaining auth
    closure is live Clerk issuer/JWKS/audience/server-secret/webhook-secret/
    publishable-key evidence plus session exchange tests; no Clerk secret value
    should be stored in this repo.
  - Verified with `npm run verify:enterprise-production-config`,
    `npm run test:unit`, `npm run typecheck`, `npm run lint`, and
    `git diff --check`.

- Current frontend auth-gating/current-env slice
  - `verify:enterprise-frontend-auth-gating` now imports and executes the route
    policy instead of relying on route/source-token presence for protected
    route behavior.
  - Every `src/app/*.tsx` route is explicitly classified as protected
    tenant/admin surface or intentional public handoff/local surface.
  - Store hydration behavior is covered: successful enterprise snapshot fetch
    is the only path to `snapshotAuthority="verified"`; failed hydration keeps
    authority `unverified` and preserves the generic auth-required state.
  - `verify:enterprise-frontend-auth-gating:env` is now a protected production
    release gate. It requires production public API and SSO origins, live Clerk
    publishable key format, production mobile variant/keychain namespace, and no
    seed demo actor/tenant ids in the frontend bundle.
  - Protected workflow env now injects
    `EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL` and
    `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` from GitHub environment vars. Clerk
    remains external identity proof; PostgreSQL `enterprise_sessions` remains
    runtime session authority.
  - Runtime E2E manifest coverage now requires
    `frontend-auth-gate-pre-sso` and `frontend-auth-gate-post-hydration`.
    Pre-SSO evidence must prove Cloudflare edge plus IdP/JWKS authority and a
    positive blocked-unauthenticated count; post-hydration evidence must prove
    signed-session plus PostgreSQL authority and a positive hydrated-session
    count. Code commit: `c4c7ae6`.

## Execution Order

Do not pull later work ahead of earlier P0 items unless it directly unblocks the
current item. The order is based on launch risk and dependency shape.

| Order | Priority | Owner Agent | Workstream | Status | Done Criteria | Verification |
|---:|---|---|---|---|---|---|
| 1 | P0 | Arendt | Live managed PostgreSQL authority | Done | Fresh remote/live DB readiness evidence is current, SSL-verified, role-isolated, and not local fallback. Completion report is green under the same database authority. | `npm run db:verify:live`, `npm run verify:enterprise-database-completion` |
| 2 | P0 | Arendt | Database backup/restore and production release evidence | Blocked on provider PITR evidence | Encrypted backup, restore drill, checksum parity, tenant sample integrity, app smoke, and RTO/RPO evidence are fresh and promotion-critical gates pass. | `npm run db:backup:encrypted`, `npm run db:restore-drill -- --require-encrypted-backup`, `npm run db:archive-ops-evidence`, `npm run verify:enterprise:production-release` |
| 3 | P0 | Sagan | Protected Cloudflare production deployment proof | In progress | Protected deploy evidence uses real Cloudflare Worker version/status/route data; synthetic production version ids are forbidden. | `npm run verify:cloudflare-protected-deployment`, `npm run verify:cloudflare-live-edge-evidence:env` |
| 4 | P0 | Sagan | Live edge, staging Hyperdrive, Queue/DLQ resources | Not started | DNS/TLS/WAF/HSTS/active Worker version/rollback evidence is live; staging Hyperdrive exists; Queue and DLQ resources are created and bound in staging/prod. | `npm run verify:cloudflare-hyperdrive-live`, Worker queue live smoke, `wrangler check` |
| 5 | P0 | Fermat | Worker cutover matrix and Express production retirement | In progress | Route migration matrix is current; read/write routes are enabled domain-by-domain in Worker; Node Express is local/dev-only or explicitly non-production; API Worker preview smoke and HTTP harness smoke run without `legacy:api:once`; Worker browser runtime evidence now covers 12 enterprise surfaces fail-closed; 47 Worker PostgreSQL transaction wrappers are centralized behind `withWorkerPostgresTransaction`; delete the legacy harness only after live Hyperdrive/session evidence permits successful tenant-data Worker parity. | `npm run verify:cloudflare-api-worker`, `npm run smoke:cloudflare-edge-preview`, `npm run smoke:cloudflare-api-worker-preview`, `npm run smoke:cloudflare-api-worker-http-harness`, `npm run test:e2e:enterprise-worker-runtime`, live Worker route E2E |
| 6 | P0 | Fermat | Worker app-level rate limit and auth negative evidence | In progress | `/api/enterprise/snapshot` now proves DB-backed cross-tenant and expired-session denial before hydration, PostgreSQL tenant+actor+route quota `429`, and fail-closed quota-store rollback. `/api/generate-resource`, `/api/enterprise/analytics`, `/api/enterprise/progress-analytics`, `/api/enterprise/continuity`, `/api/enterprise/support-sla`, `/api/enterprise/accessibility`, `/api/enterprise/implementation-readiness`, `/api/enterprise/implementation/launch-evidence`, `/api/enterprise/risk-register`, `/api/enterprise/service-health`, `PATCH /api/enterprise/launch-work-orders/:id`, `POST /api/enterprise/incidents`, `POST /api/enterprise/approvals`, `POST /api/enterprise/data-governance/exports`, and `POST /api/enterprise/invitations` now also prove revoked PostgreSQL sessions and spoofed tenant/user/role headers fail before domain SQL, AI/model calls, or persistence side effects. Remaining closure is rolling equivalent proof across the remaining Worker route classes, `verify:enterprise-route-auth`, and live session authority evidence. | Worker 429/auth-negative tests, `npm run verify:cloudflare-api-worker`, `npm run verify:enterprise-route-auth`, `npm run smoke:enterprise-route-auth-boundary`, session authority live evidence |
| 7 | P0 | Planck | Frontend production auth gate and snapshot authority | In progress | Production UI does not render protected tenant data before verified API/session hydration; local/mock snapshot fallback cannot become verified in production. Static/current-env proof now covers route classification, store authority promotion, Clerk public env, production SSO/API origins, seed-id denial, and runtime E2E manifest coverage for pre-SSO blocked UI plus post-session tenant UI. Remaining closure is producing those deployed browser/mobile runtime artifacts against real Clerk/session authority. | `npm run verify:enterprise-frontend-auth-gating`, `npm run verify:enterprise-frontend-auth-gating:env`, deployed production auth-gate E2E, `npm run verify:enterprise-runtime-e2e-evidence:env` |
| 8 | P0 | Ramanujan | Runtime security headers, route auth, observability/privacy, and Cloudflare verifier behavior gates | Done | HTTP security headers, route authorization, observability/privacy, and Cloudflare Worker/deployment contracts execute real runtime tests instead of passing on source-token presence. HTTP security header, route-auth boundary, observability privacy, Cloudflare API Worker, and Cloudflare deployment local runtime proofs are behavior-backed. Protected/live-edge evidence remains a separate Sagan blocker. | `npm run verify:enterprise-http-security-headers`, `npm run verify:enterprise-route-auth`, `npm run verify:enterprise-observability-privacy`, `npm run verify:cloudflare-api-worker`, `npm run verify:cloudflare-deployment` |
| 9 | P1 | Fermat | Central API validation, idempotency, platform outbox | Not started | All mutating routes have body/query/params validation, idempotency policy, and transaction-bound outbox records or explicit exemptions. | Supertest/Worker bad-input tests, `npm run verify:enterprise-idempotency-keys` |
| 10 | P1 | Fermat | AI sync generate failover and allow-list DTO redaction | Not started | Synchronous generation follows governed failover or fails closed; credential/session/webhook/provider DTOs return allow-listed fields only. | AI failover tests, `npm run verify:enterprise-live-response-redaction` |
| 11 | P1 | Planck | Native mobile runtime and store evidence | Not started | iOS/Android smoke covers SSO handoff, SecureStore restore/clear, HTTPS enforcement, offline posture, signed checksum, and store build evidence. | Native smoke or EAS evidence, `npm run verify:mobile-release`, `npm run verify:enterprise-runtime-e2e-evidence:env` |
| 12 | P1 | Sagan/Ramanujan | Static/live evidence separation and source-theater cleanup | In progress | Production release reports clearly distinguish static wiring from promotion-critical current-env/live evidence; source contracts are reduced to wiring-only checks. Access Control, Security Settings, Roster Management, Assignment Management, Data Governance UI, Reports UI, Billing UI, Cross-workflow UI, Role Journey UI, Session/Tenant Operation UI, District Launch UI, Compliance Policy UI, Admin Command Center UI, frontend auth-gating static/current-env policy, and runtime E2E auth-gate manifest coverage are now behavior-backed. Remaining frontend closure is deployed runtime E2E/current-env artifacts, not source-token cleanup. | `npm run verify:enterprise-access-control-ui`, `npm run verify:enterprise-security-settings-ui`, `npm run verify:enterprise-roster-management-ui`, `npm run verify:enterprise-assignment-management-ui`, `npm run verify:enterprise-data-governance-ui`, `npm run verify:enterprise-reports-ui`, `npm run verify:enterprise-billing-ui`, `npm run verify:enterprise-cross-workflow-ui`, `npm run verify:enterprise-role-journey-ui`, `npm run verify:enterprise-session-tenant-operation-ui`, `npm run verify:enterprise-district-launch-ui`, `npm run verify:enterprise-compliance-policy-ui`, `npm run verify:enterprise-admin-command-center-ui`, `npm run verify:enterprise-frontend-auth-gating`, `npm run verify:enterprise-frontend-auth-gating:env`, `npm run verify:enterprise-runtime-e2e-evidence`, `npm run verify:enterprise:production-release`, `npm run verify:enterprise-database-completion` |
| 13 | P1 | Arendt | Remote RLS/grant drift and PostgreSQL-authoritative fallback closure | Not started | Remote forced RLS, tenant isolation, backup/app least privilege, credential isolation, and no production file fallback are proven live. | `npm run db:verify:live`, credential isolation live evidence verifier |
| 14 | P2 | Fermat/Sagan | Worker monolith split after parity | Not started | Hono routers are split by domain without route inventory drift or auth/validation regressions. | Route inventory snapshot, `npm run verify:cloudflare-api-worker`, `npm run typecheck`, `npm run lint` |
| 15 | P2 | Arendt | Migration/history and Postgres major-version policy | Not started | Duplicate historical migrations are documented without mutating applied history; target Postgres major policy is explicit across local, CI, and managed DB. | `npm run db:verify`, migration verifier tests, restore drill |

## Agent Report Summaries

The five agent reports are ordered by launch dependency, not by convenience.
Use this queue before starting any new enterprise slice:

| Rank | Agent | Report status | Start/continue rule |
|---:|---|---|---|
| 1 | Arendt: Database | Complete report, open blockers | Start here when DigitalOcean provider recovery/PITR evidence or recovery-policy approval is available. |
| 2 | Sagan: Cloudflare/SecOps | Complete report, open blockers | Start here when protected Cloudflare/GitHub environment evidence can be generated with approval. |
| 3 | Fermat: Backend/API/Auth/AI | Complete report, open blockers | Start after edge/Worker production evidence exists, unless the work is a local-safe verifier/negative-test improvement. |
| 4 | Planck: Frontend/Mobile | Complete report, open blockers | Start after verified API/session/edge authority can support deployed E2E and native release evidence. |
| 5 | Ramanujan: Test/Evidence | Complete report, active local-safe work | Continue here whenever external evidence for ranks 1-2 is blocked; do not use this to hide missing live evidence. |

### Arendt: Database

Primary launch blockers:

- Live PostgreSQL gate is stale or red. The old readiness report showed
  `requireLive:false`, skipped live checks, and an outdated migration count.
- Database completion was red because the Postgres UI read-model smoke lacked
  `DATABASE_URL`.
- Production release evidence remained red, including DB live, restore,
  dependency audit, signed artifact, and live evidence gates.
- Backup/restore must be refreshed with real encrypted drill evidence.
- Local PostgreSQL must remain regression-only; managed remote DB must be the
  release authority.

### Fermat: Backend/API/Auth/AI

Primary launch blockers:

- Worker cutover is incomplete and Express still represents a second possible
  production runtime.
- Worker-side application rate limiting is now proven for the snapshot,
  generate-resource, analytics, progress-analytics, continuity, support-SLA,
  accessibility, implementation-readiness, launch-evidence, risk-register,
  service-health, incident-create, approval-submission, data-export,
  invitation-create, and launch work-order update routes, but not yet across
  every Worker route class.
- Runtime auth is improved, and snapshot route-level negative proof now covers
  expired and cross-tenant session proofs before hydration. Generate-resource,
  analytics, progress-analytics, continuity, support-SLA, accessibility,
  implementation-readiness, launch-evidence, risk-register, service-health,
  incident-create, approval-submission, data-export, invitation-create, and
  launch work-order update now cover revoked
  PostgreSQL sessions and spoofed tenant/user/role headers before protected SQL,
  AI/model calls, or persistence side effects; equivalent revoked/spoofed
  coverage still needs to reach the remaining Worker route classes.
- API validation, idempotency, platform outbox, sync generation failover, and
  response DTO allow-listing remain P1 hardening items.

### Planck: Frontend/Mobile

Primary launch blockers:

- Production-mode route guard is not yet proven by E2E.
- Snapshot authority must fail closed in production and never treat local/mock
  fallback as verified.
- UI verifier source-token checks must become behavior-driven.
- Native iOS/Android runtime evidence and store evidence are still required for
  launch.

### Sagan: Cloudflare/SecOps

Primary launch blockers:

- Protected deploy evidence must prove real Cloudflare version/route promotion,
  not synthetic ids.
- Live edge evidence must prove DNS, TLS, WAF, HSTS, Worker version, rollback,
  and response headers.
- Staging Hyperdrive is missing, so production DB path is not rehearsed.
- Queue/DLQ remote resources need real Cloudflare creation and binding proof.
- Protected workflow should run the production release gate, not a weaker local
  verify path.

### Ramanujan: Test/Evidence

Primary launch blockers:

- HTTP security headers now have focused behavior proof in `f85713f`;
  route-auth now has verifier-enforced signed-session boundary proof in
  `296aa8d`; Cloudflare API Worker now has behavior-backed Worker suite proof;
  Cloudflare deployment now has edge-router and edge-preview behavior proof;
  observability/privacy now has verifier-enforced request-log privacy, metrics
  access, and readiness-redaction behavior proof in `e7d483c`; Access Control
  UI now has verifier-enforced browser evidence for endpoint hydration, review
  text, viewport, and screenshot output in `5a460bd`; Roster Management UI now
  has verifier-enforced browser interaction evidence for dry-run/apply import
  proof, idempotency key, payload hash, endpoint hydration, viewport, and
  screenshot output in `9c59f78`; Assignment Management UI now has
  verifier-enforced browser action evidence for submission review, LMS retry,
  rubric attachment, LMS sync, close-assignment controls, endpoint hydration,
  viewport, and screenshot output in `5b42e9a`; Data Governance UI now has
  verifier-enforced browser action evidence for export, retention dry-run, DSR
  creation, form accessibility, POST endpoint hydration, viewport, and
  screenshot output in `2a962f0`; Reports UI now has verifier-enforced browser
  action evidence for Audit Activity export, renewal evidence export, POST
  report-export hydration, viewport, and screenshot output in `96058bc`;
  Billing UI now has verifier-enforced browser action evidence for plan/status
  selection, billing field accessibility, billing-plan PATCH hydration, save
  proof text, viewport, and screenshot output in `21538a3`; Cross-workflow UI
  now has verifier-enforced canonical report evidence for responsive
  Assignment/Data Governance controls, Reports/Billing keyboard recovery,
  injected 503 handling, endpoint hydration, viewport, and screenshot output in
  `26de9f7`; Role Journey UI now has verifier-enforced canonical report
  evidence for launch-owner, teacher, school-admin, and district-admin journeys,
  route visits, QA URLs, page text assertions, endpoint hydration, viewport, and
  screenshot output in `dcea171`; Session/Tenant Operation UI now has
  verifier-enforced canonical report evidence for session bootstrap recovery,
  production SSO handoff, mobile expired-session recovery, SSO callback
  exchange/spoof resistance, step-up/access-review handoff, policy-exception
  expiry review, cross-tenant denial, tenant-scoped workspace switching,
  timeout policy tuning, long-operation state, long-operation cancellation,
  endpoint/auth-denial evidence, tenant-header cleanliness, screenshots, and
  clean console/network behavior in `69e9414`; District Launch UI now has
  verifier-enforced runtime browser evidence for queue controls, unique
  accessible work-order actions, launch work-order `Start` mutation, PATCH
  endpoint hydration, success proof text, viewport, screenshot output, and clean
  console/network behavior in `144fd60`; Compliance Policy UI now has
  verifier-enforced runtime browser evidence for remediation queue controls,
  policy status/effect/severity/approval controls, policy effective-date and
  change-summary fields, `Save Policy` action evidence, policy PATCH endpoint
  hydration, success proof text, viewport, screenshot output, and clean
  console/network behavior in `5dcf58c`; Admin Command Center UI now has
  verifier-enforced runtime browser evidence for trust evidence export,
  incident creation, audit search field evidence, export/filter controls,
  endpoint hydration, success proof text, viewport, screenshot output, and clean
  console/network behavior in `badc0c0`.
- The local-safe read-model UI verifier source-fragment cleanup is now complete
  for Access Control, Security Settings, Roster Management, Assignment
  Management, Data Governance, Reports, Billing, Cross-workflow, Role Journey,
  Session/Tenant Operation, District Launch, Compliance Policy, and Admin
  Command Center. Remaining frontend evidence cleanup is outside that read-model
  UI set, especially frontend auth-gating/current-env proof.
- Static wiring evidence must be labeled separately from promotion-critical
  current-env/live evidence.
- Cloudflare API Worker deploy config is locally hardened in `1b3d588`:
  production rate-limit vars are explicit under `env.production.vars`, staging
  no longer requires a missing Hyperdrive binding, and
  `verify:cloudflare-deployment` now expects the current 5/5 Worker HTTP
  harness smoke. Remote Cloudflare Worker scripts and the
  `digentra-classroom-ai-outbox-dispatch` Queue/DLQ were later created in the
  Cloudflare account, and the resource inventory gate passed against current
  env before Worker secret inventory was added. A follow-up local-safe config
  slice moved production Worker/API/CORS
  hostnames off `.digentra.example` and added negative verifier behavior checks
  for reserved/local/staging hostnames. The required API Worker metrics secret
  is now present in both GitHub environment secret inventory and Cloudflare
  Worker secret inventory, and `verify:cloudflare-remote-resources:env` passes
  9/9. `verify:cloudflare-protected-deployment:env` now also checks the live
  GitHub environment protection policy and currently fails because the account
  plan rejected required-reviewer protection. The verifier now has an explicit
  `external_signed_approval` fallback that requires a separately signed
  `digentra-cloudflare-production-approval-v1` manifest, RSA-SHA256
  verification, two MFA-reviewed security/platform approvers, target/version
  binding, signed-artifact digest binding, and secret-free source reports. The
  remaining Order 3 closure is to upgrade/configure GitHub environment
  required-reviewer protection or provide real signed external approval
  evidence, then redeploy through the protected workflow and collect live
  DNS/route/protected promotion evidence.

## Next Cursor

Order 2 restore/backup implementation evidence is complete, but production
promotion remains blocked until provider-level PITR/latest-restorable-time
evidence exists or the recovery policy is explicitly changed. While that
external provider decision is pending, continue with the next actionable P0:
Order 3 protected Cloudflare production deployment proof. Remote Worker, Queue,
Hyperdrive, and API Worker metrics-secret inventory now exist and the
current-env remote resource gate passes 9/9. The external signed approval model
is now encoded in `verify:cloudflare-protected-deployment:env`, and the separate
`verify:cloudflare-approval-evidence:env` gate now enforces that approval before
any Worker version deploy command. No real signed approval evidence has been
supplied yet. The next Order 3 slice is to close the protected approval policy
with either native GitHub required-reviewer environment protection or a real
`digentra-cloudflare-production-approval-v1` JSON signed by the approved release
key, then run the protected Cloudflare workflow, redeploy the corrected
production host config through that path, collect the protected deployment
evidence manifest, run live edge evidence against `api.classroom.digentra.co`,
and close any live manifest violations without introducing raw secret material
into evidence. Do not start Worker monolith
splitting, UI cleanup, or P2 migration policy until release-critical database
backup/restore and Cloudflare evidence are no longer blocking the launch path.
If protected Cloudflare execution is not approved or the required environment
variables are still absent, continue the local-safe Order 6 path by rolling
revoked/spoofed credential and PostgreSQL route-quota proof across the remaining
Worker route classes, then use the rank-5 Ramanujan path only for evidence
verifiers that can be made behavior-backed without pretending to close live
production evidence.
