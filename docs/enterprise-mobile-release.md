# Enterprise Mobile Release

Digentra Classroom ships web and mobile from the same Expo codebase. Enterprise
mobile release readiness is defined by `app.json`, `eas.json`, and the same
API contract used by the Cloudflare-fronted web app.

## App Identity

- `app.json` owns the public Expo app identity.
- iOS uses `com.digentra.classroom` as `ios.bundleIdentifier`.
- Android uses `com.digentra.classroom` as `android.package`.
- `runtimeVersion.policy=appVersion` ties native runtime compatibility to the
  release version.
- `ios.infoPlist.ITSAppUsesNonExemptEncryption=false` documents that the app
  does not add custom non-exempt encryption.
- `android.permissions=[]` keeps native permissions explicit and minimal unless
  a feature genuinely needs more.

## EAS Profiles

- `eas.json` pins the EAS CLI policy with `cli.version`.
- `build.preview` creates internal tester artifacts and points at the staging
  HTTPS API origin.
- `build.production` enables auto-incremented store builds, uses the production
  channel, points `EXPO_PUBLIC_API_BASE_URL` at the production HTTPS API origin,
  and keeps `ENTERPRISE_STATE_BACKEND=postgres`.
- Mobile builds must keep `REQUIRE_ENTERPRISE_SESSION=true` and
  `REQUIRE_TENANT_HEADER=true`, matching the API and Cloudflare edge contracts.

## Secret Boundary

Do not put server secrets in `app.json`, `eas.json`, or any `EXPO_PUBLIC_`
variable. `DATABASE_URL`, `DATABASE_MIGRATION_URL`, `OPENAI_API_KEY`, and
`FAL_KEY` stay server-side in the deployment secret manager. Mobile clients only
receive public runtime configuration such as `EXPO_PUBLIC_API_BASE_URL`.

## Native Storage and Offline Data

Mobile builds must not store provider secrets, database credentials, access
tokens, tenant exports, AI payloads, or sensitive offline classroom records in
AsyncStorage or other plaintext client storage. Sensitive offline support stays
disabled until native secure storage is added through platform Keychain/Keystore
or an approved secure-storage module.

`enterpriseMobileReleaseReadiness` records the current policy:

- `asyncStorageAllowedForSensitiveData=false`
- `sensitiveOfflineStorageAllowed=false`
- native secure storage is required before sensitive offline support
- `EXPO_PUBLIC_ENTERPRISE_SESSION_ID`, provider keys, and database URLs are
  forbidden client storage keys

## Production Auth Flow

Production mobile builds must require the same enterprise session and tenant
header model as web and Cloudflare:

- `REQUIRE_ENTERPRISE_SESSION=true`
- `REQUIRE_TENANT_HEADER=true`
- no demo session bootstrap in production
- no public bundled tenant, actor, or session identifiers
- invitation and SSO flows must use the shared enterprise API contract

Preview builds may keep public demo identity only outside production.

## High-Risk Session Recovery

Production mobile builds must recover from high-risk session decisions without
falling back to demo bootstrap or keeping stale local identity:

- expired or rejected enterprise sessions clear the runtime session and actor
  before re-authentication
- expired policy exception approvals reopen the device trust risk queue instead
  of silently trusting a previous approval
- privileged session anomalies require owner review, mobile recovery, and a
  short-lived exception expiry window
- recovery states are tracked as `high_risk_session_recovery`,
  `policy_exception_expired`, and `privileged_session_anomaly`
- screenshot-backed policy exception expiry review evidence is captured by
  `npm run test:e2e:enterprise-session-tenant-operation` at
  `work/e2e/enterprise-policy-exception-expiry-review.png`
- screenshot-backed expired-session mobile auth handoff evidence is captured by
  `npm run test:e2e:enterprise-session-tenant-operation` at
  `work/e2e/enterprise-mobile-expired-session-recovery-handoff.png`

## Network Failure States

Mobile clients must classify network failures into safe operational states
instead of leaking raw provider, database, HTML, or origin errors:

- `offline_or_unreachable_api`
- `enterprise_session_required`
- `tenant_header_required`
- `rate_limited`
- `invalid_json_or_wrong_origin`
- `maintenance_or_retryable_server_error`
- `high_risk_session_recovery`
- `policy_exception_expired`
- `privileged_session_anomaly`

Production mobile builds reject local, demo, or non-HTTPS API origins.

## Store Release Evidence

Every App Store or Play promotion must attach release evidence:

- EAS build id
- Git commit SHA
- App Store Connect build number
- Play Console version code
- release channel
- runtimeVersion policy
- production API origin
- privacy manifest review
- signed artifact checksum
- rollback target
- high-risk session recovery runbook
- policy exception expiry review evidence

## Verification

- `npm run verify:mobile-release` checks the Expo app identity, EAS preview and
  production profiles, public API origin policy, secret boundary, native storage
  policy, production auth flow, network failure states, store release evidence,
  and readiness gate wiring.
- `npm run verify:enterprise` and
  `ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://... npm run verify:enterprise:postgres`
  include the mobile release contract as a required production readiness check.
