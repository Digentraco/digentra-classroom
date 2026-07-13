# Enterprise SecOps Provenance

Digentra Classroom release evidence must be repeatable, reviewable, and safe to
share with enterprise security, procurement, and incident responders.

`npm run verify:enterprise-secops-provenance` writes:

- `work/enterprise-secops-provenance-report.json`
- `work/enterprise-secops-sbom.json`

`npm run verify:enterprise-tabletop-incident-drill` writes:

- `work/enterprise-tabletop-incident-drill-report.json`

`npm run verify:enterprise-production-runbooks` writes:

- `work/enterprise-production-runbooks-report.json`

`npm run verify:enterprise-sast-sarif` writes:

- `work/enterprise-sast-sarif-report.json`
- `work/enterprise-sast-eslint.sarif`

`npm run scan:security` writes:

- `work/enterprise-security-scanner-cli-report.json`
- `work/enterprise-gitleaks-report.json`
- `work/enterprise-osv-scanner-report.json`

`npm run verify:enterprise-signed-artifacts` writes:

- `work/enterprise-signed-artifacts-report.json`

`npm run verify:cloudflare-protected-deployment` writes:

- `work/cloudflare-protected-deployment-report.json`

The report is generated from the current source tree, `package.json`,
`package-lock.json`, Git metadata, the enterprise readiness workflow, this
runbook, the security baseline, and the tabletop incident drill manifest. The
SBOM evidence is lockfile-derived and records dependency names, versions,
licenses when present, and the SHA-256 digest of `package-lock.json`.

## Secret Hygiene

The SecOps provenance gate scans source, configuration, docs, workflows, and
tests for high-confidence secret patterns:

- OpenAI-style API keys
- GitHub personal access tokens
- AWS access key identifiers
- private key blocks
- PostgreSQL credential URLs
- direct assignments for provider keys, webhook secrets, backup encryption keys,
  and `PGPASSWORD`
- generic populated environment assignments whose names contain or end in
  secret-bearing terms such as `PASSWORD`, `SECRET`, `TOKEN`, `CREDENTIAL`,
  `*_API_KEY`, `*_ACCESS_KEY`, `*_PRIVATE_KEY`, or `*_ENCRYPTION_KEY`

Documented examples, local development database URLs, redacted placeholders, and
test fixtures are counted separately as ignored fixture findings. Empty
assignments in `.env` / `.env.example` are allowed; populated local password,
token, or encryption-key values are not. Any unapproved high-confidence finding
fails the gate.

Secrets must stay in the deployment secret manager. They must not be committed
to source, generated reports, readiness artifacts, screenshots, mobile bundles,
Cloudflare config, backup manifests, restore reports, or operational records.

## Dependency Evidence

Release candidates must keep `package-lock.json` committed and in sync with
`package.json`. The SecOps provenance gate records:

- direct dependency count
- development dependency count
- transitive component count
- lockfile version
- lockfile SHA-256 digest
- generated SBOM evidence path
- lockfile integrity policy results

`npm run audit` remains the vulnerability gate. The SecOps provenance gate
provides dependency inventory and provenance evidence so audit results can be
matched to the exact lockfile used for release.

## SAST/SARIF Code Scanning

Release candidates must generate a first-class SARIF artifact before promotion.
`npm run verify:enterprise-sast-sarif` runs ESLint with
`@microsoft/eslint-formatter-sarif`, normalizes the SARIF run with enterprise
`automationDetails.id=digentra-enterprise-eslint-sast/`, and validates that the
file is SARIF 2.1.0, has an ESLint `tool.driver`, has no warning or error-level
findings, uses repository-relative source artifact URIs, and contains no secret-like
values such as provider keys, private keys, GitHub tokens, AWS access key IDs, or
PostgreSQL credential URLs.

The CI job uploads `work/enterprise-sast-eslint.sarif` through
`github/codeql-action/upload-sarif@v4` with category
`digentra-enterprise-eslint-sast` and scoped `contents: read`, `actions: read`,
and `security-events: write` permissions. The same job preserves
`work/enterprise-sast-sarif-report.json` and the SARIF file as
`enterprise-sast-sarif-reports`.

## Security Scanner CLI

Release candidates must also pass the local security scanner CLI gate.
`npm run scan:security` runs Semgrep against tracked runtime source, Gitleaks
against git history with redacted findings, and OSV Scanner against
`package-lock.json`. Approved redaction-test fixtures are counted separately;
any unapproved Semgrep finding, Gitleaks secret, missing scanner CLI, or OSV
vulnerability fails the gate. The workflow installs pinned scanner versions via
`scripts/ci/install-security-scanners.sh` and uploads
`work/enterprise-security-scanner-cli-report.json`,
`work/enterprise-gitleaks-report.json`, and
`work/enterprise-osv-scanner-report.json` as
`enterprise-security-scanner-cli-reports`.

## Signed Deployment Artifact Enforcement

Production release candidates must provide signed deployment artifact evidence
before promotion. `npm run verify:enterprise-signed-artifacts` verifies the
package script, GitHub Actions workflow wiring, and production fail-closed policy.
When `REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS=true`, `APP_ENV=production`,
`NODE_ENV=production`, `CLOUDFLARE_ENV=production`,
`DEPLOYMENT_TARGET=production`, `DEPLOYMENT_TARGET=cloudflare-production`, or
`MOBILE_RELEASE_CHANNEL=production`, `ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH`
must point to a local `work/*.json` manifest.

The manifest schema is `digentra-signed-deployment-artifacts-v1`. It must cover
the Cloudflare API Worker, web bundle, Cloudflare edge Worker, iOS mobile,
Android mobile, and database migration bundle artifacts. Each artifact must
carry a SHA-256 digest, build command, size, artifact URI, and a verified GitHub
artifact attestation
with `actions/attest@v4`, issuer `https://token.actions.githubusercontent.com`,
SLSA provenance predicate, matching source repository/workflow, matching subject
digest, a local attestation bundle path, and `gh attestation verify` evidence.
For local `work/deployment-artifacts/*` URIs, the verifier opens the artifact
file and recomputes its SHA-256 digest and byte size before accepting the
manifest. The referenced attestation bundle must also exist and be non-empty.
For OCI artifact URIs, the digest embedded in the URI must match the manifest
artifact digest.

The `cloudflare_api_worker` artifact has an additional security-evidence
contract. Its manifest entry must reference the API Worker contract report,
Hyperdrive live report, API Worker dry-run log, and API Worker dry-run bundle
directory under `work/`. Local
integrity validation opens those files and rejects API release evidence unless
the Worker route/binding contract is green, Hyperdrive production cache/TLS/user
policy is green, the dry-run log proves a Cloudflare Worker dry-run without
secret material, and the dry-run bundle directory exists with at least one
generated file.

The enterprise readiness workflow has a least-privilege signed-artifacts job
with `contents: read`, `id-token: write`, and `attestations: write`; the
signed-artifacts job itself runs API Worker contract evidence, Cloudflare API
Worker dry-run evidence, and Hyperdrive production config evidence before it
signs `work/enterprise-signed-artifacts-report.json` through
`actions/attest@v4`, then verifies the resulting GitHub/Sigstore attestation via
`gh attestation verify` bound to the repository, GitHub OIDC issuer, and SLSA
provenance predicate. The job preserves both
`work/enterprise-signed-artifacts-report.json` and
`work/enterprise-signed-artifacts-report-attestation.json` under
`enterprise-signed-artifact-reports`. The verifier scopes this workflow check to
the `signed-artifacts` job so protected deployment tokens cannot mask missing
signed-artifact evidence production. The local verifier skips manifest validation
only for non-production local runs where no evidence path is configured.
Production profiles must fail closed rather than shipping unsigned or
unverifiable deployment artifacts.

The protected `cloudflare-production` release path sets
`REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS=true` and
`ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH=work/enterprise-signed-artifacts-evidence.json`,
then downloads the `enterprise-signed-artifact-reports` artifact bundle into
`work/` before running `npm run verify:enterprise-signed-artifacts`. The
protected release job also re-runs the Cloudflare API Worker, Hyperdrive, and
dry-run evidence before validating the signed manifest, so a stale or absent
manifest cannot be replaced by source-token workflow wiring. If the manifest is
absent, stale, unsigned, missing a required artifact kind, missing the
Cloudflare API Worker security evidence, or contains secret-like material, the
protected release job stops before the broader release gate or Cloudflare
deployment evidence builder can claim a signed artifact.

## Cloudflare Protected Deployment Evidence

Cloudflare production promotion must be manual, protected, and auditable.
`npm run verify:cloudflare-protected-deployment` validates the protected
`cloudflare-production` GitHub environment workflow and, for production or
explicit release profiles, requires `CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH`
to point to a local `work/*.json` evidence manifest.

The manifest must prove the reviewed change ticket, required environment
reviewers, self-review prevention, production Worker name/route/zone evidence,
hashed Worker dry-run bundle, `npm run verify:cloudflare-deployment`,
`npm run verify:cloudflare-api-worker`,
`npm run verify:cloudflare-hyperdrive-live`,
`./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --dry-run --outdir work/cloudflare-worker-dry-run`,
`./node_modules/.bin/wrangler deployments status --env production --json`, signed
`cloudflare_worker` artifact evidence, rollback command, source readiness
reports, and recursive secret-material rejection.

The production workflow attests the exact `package-lock.json` Wrangler version
before using the local binary. Native GitHub environment approval identities are
resolved from the workflow-run review-history API, kept distinct from the
dispatcher, and bound to the workflow run id, attempt, and commit SHA. The
signed external-approval fallback preserves its signed reviewer identities and
timestamps through the same sanitized manifest fields.

### Lockfile Integrity Policy

The local SecOps gate is not a substitute for `npm run audit`, but it must pass
before release evidence is trusted. The gate fails when `package-lock.json`
contains registry packages without SRI integrity, packages without resolved
tarball URLs, direct `file:`, `link:`, Git, GitHub, or HTTP(S) dependency specs,
bundled package payloads, non-registry tarballs, or unreviewed install scripts.

Install scripts are allowed only for reviewed native/tooling packages pinned by
path and version in the verifier allow-list. Any package upgrade that changes an
install-script package version requires a conscious review and verifier update,
not a silent lockfile drift.

## Artifact Provenance

Every enterprise readiness run must preserve the source revision and artifact
evidence needed to reconstruct a release decision:

- Git branch and commit SHA
- dirty-worktree state at verification time
- `package-lock.json` SHA-256 digest
- `work/enterprise-production-readiness-report.json`
- `work/enterprise-database-readiness-report.json`
- `work/enterprise-database-completion-report.json`
- `work/enterprise-database-promotion-evidence-report.json`
- `work/enterprise-backup-key-custody-evidence.json`
- `work/enterprise-backup-key-custody-report.json`
- `work/enterprise-auth-key-custody-evidence.json`
- `work/enterprise-auth-key-custody-report.json`
- `work/database-promotion-evidence-history/*.json`
- `work/enterprise-secops-provenance-report.json`
- `work/enterprise-secops-sbom.json`
- `work/enterprise-sast-sarif-report.json`
- `work/enterprise-sast-eslint.sarif`
- `work/enterprise-signed-artifacts-report.json`
- `work/enterprise-signed-artifacts-evidence.json`
- `work/cloudflare-protected-deployment-report.json`
- `work/cloudflare-protected-deployment-evidence.json`
- `work/enterprise-tabletop-incident-drill-report.json`
- `docs/enterprise-tabletop-incident-drill.json`
- `work/enterprise-production-runbooks-report.json`
- `docs/enterprise-production-runbooks.json`
- backup, restore, and operations-evidence reports generated by live PostgreSQL
  release drills

The database promotion evidence packet is the database-specific subset of this
artifact set. It ties static DB readiness, live PostgreSQL readiness,
backup/restore drill evidence, operations evidence archival, redaction
requirements, backup key custody evidence, artifact path scoping, SHA-256 digest pinning, freshness enforcement,
restore drill cadence enforcement,
`releaseProvenance`, and production role/env separation to the same source revision,
package-lock digest, dirty-worktree state, and CI run identity.
Archive-referenced database evidence must stay under `work/` as local JSON
artifacts; external paths, parent traversal, non-JSON evidence, and artifacts
older than `DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES` are rejected before
promotion evidence is approved. Generated readiness, completion, and production
reports must have every check item passed with unique check names plus summary counts present and matching the item list,
so fixed numeric `summary.passed` thresholds cannot hide newly failed
database checks. The production readiness report also carries
`databasePromotionEligibility`, so local file-backed `ok: true` evidence is
explicitly `not-eligible`, live PostgreSQL prerequisite evidence is
`evidence-pending`, and final database promotion approval requires the promotion
evidence packet to pass. The encrypted backup manifest, restore drill report, and
database operations archive must also pass
`generated-backup-restore-artifact-link-valid`, proving they point to the same
manifest path, encrypted artifact path, backup checksum, backup run ID, restore
record, and write record types without exposing plaintext dump paths.
`generated-encrypted-backup-artifact-integrity-valid` then reads the encrypted
backup artifact under the managed evidence directory and compares its byte size
and SHA-256 to the manifest, so a missing or tampered `.enc` file cannot be
approved by stale JSON evidence. Restore drill evidence must carry
`restoreDrill.nextDueAt` from `DATABASE_RESTORE_DRILL_CADENCE_DAYS`; missing,
mismatched, or overdue restore drill cadence evidence is rejected before
promotion evidence is approved. Artifacts from another source revision or CI run
identity are rejected even when their timestamps and SHA-256 digests are valid.
Every database promotion evidence report also creates an immutable history
snapshot under `work/database-promotion-evidence-history/`; duplicate paths fail
with create-only write behavior so older promotion decisions cannot be
overwritten by a later rerun.

GitHub Actions uploads `work/*.json` and `work/**/*.json` as
`enterprise-readiness-reports`, uploads SAST output as
`enterprise-sast-sarif-reports` plus GitHub code scanning SARIF, and uploads
signed deployment artifact evidence as `enterprise-signed-artifact-reports`.
Cloudflare production deployment evidence is uploaded as
`cloudflare-protected-deployment-evidence`.
These reports are evidence artifacts and must not contain raw secrets, local
absolute paths, provider payloads, or unredacted database endpoint details.

## Security Review Checklist

Before approving a production promotion, review:

- all required readiness gates are green
- `npm run audit` has no moderate-or-higher vulnerabilities
- `npm run verify:enterprise-sast-sarif` produced
  `work/enterprise-sast-eslint.sarif` and the CI uploaded it through
  `github/codeql-action/upload-sarif@v4`
- `npm run verify:enterprise-signed-artifacts` produced
  `work/enterprise-signed-artifacts-report.json`; production releases also
  provide `ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH` with verified artifact
  attestations for API, web, Cloudflare Worker, mobile, and migration artifacts
- `npm run verify:cloudflare-protected-deployment` produced
  `work/cloudflare-protected-deployment-report.json`; production Cloudflare
  promotion also provides `CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH` with
  protected environment approval, Wrangler dry-run/status, and rollback evidence
- lockfile integrity policy has no blocked findings
- secret scan has no blocked findings
- `package-lock.json` digest matches the release report
- database migration checksums are immutable and sequential
- PostgreSQL backup/restore evidence exists and is redacted
- AI provider credentials are server-side and rotation lineage is intact
- web and mobile clients expose no provider secrets or demo sessions
- Cloudflare config keeps DNS/TLS/WAF/rate-limit/security-header posture
  explicit
- rollback uses previous deployment artifacts and forward-only corrective
  database migrations

## Incident Drill Checklist

Use this checklist for quarterly release-readiness drills and whenever a release
gate fails. The current machine-readable drill record lives in
`docs/enterprise-tabletop-incident-drill.json`; it must stay tied to
`enterprise_incident` operational evidence, include the source readiness reports,
cover database, API/backend, frontend, mobile, and Cloudflare participants, and
set `nextDueAt` no more than 95 days after `conductedAt`.

- preserve the failed readiness report and SecOps provenance report
- identify the first failed required gate and owning surface
- confirm whether customer data, provider secrets, database credentials, or
  generated reports were exposed
- rotate affected credentials when a secret finding is confirmed
- rerun `npm run verify:enterprise-secops-provenance` after remediation
- rerun `npm run verify:enterprise` or `npm run verify:enterprise:postgres`
  according to the impacted surface
- record the incident, root cause, remediation commit, and follow-up owner in
  enterprise operational evidence
- rerun `npm run verify:enterprise-tabletop-incident-drill` and verify
  `work/enterprise-tabletop-incident-drill-report.json` is uploaded with the
  release evidence bundle

## CI/CD Contract

The production readiness path must include:

- `npm run verify:enterprise-secops-provenance`
- `npm run verify:enterprise-sast-sarif`
- `npm run scan:security`
- `npm run verify:enterprise-signed-artifacts`
- `npm run verify:cloudflare-protected-deployment`
- `npm run verify:enterprise-tabletop-incident-drill`
- `npm run verify:enterprise-production-runbooks`
- `npm run verify:enterprise`
- `npm run verify:enterprise:postgres` for PostgreSQL release candidates
- `npm run verify:enterprise-database-promotion-evidence`
- `npm run audit`
- GitHub Actions `actions/upload-artifact@v4` for `work/*.json`
- GitHub Actions `github/codeql-action/upload-sarif@v4` for
  `work/enterprise-sast-eslint.sarif`
- GitHub Actions `actions/upload-artifact@v4` for
  `work/enterprise-security-scanner-cli-report.json`,
  `work/enterprise-gitleaks-report.json`, and
  `work/enterprise-osv-scanner-report.json`
- GitHub Actions `actions/attest@v4` for
  `work/enterprise-signed-artifacts-report.json`
- GitHub Actions `actions/upload-artifact@v4` for
  `work/cloudflare-protected-deployment-report.json` and
  `work/cloudflare-protected-deployment-evidence.json`

The remaining production rollout work is to collect real
`work/enterprise-signed-artifacts-evidence.json` manifests from the final API,
web, Cloudflare Worker, mobile, and database migration build targets once those
protected deployment targets are fixed.
