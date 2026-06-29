# Enterprise Mobile Release

Digentra Classroom ships web and mobile from the same Expo codebase. Enterprise
mobile release readiness is defined by `app.json`, `eas.json`, and the same
API contract used by the Cloudflare-fronted web app.

## App Identity

- `app.json` owns the baseline Expo app identity.
- `app.config.js` resolves the build-profile-specific native identity before
  EAS creates an artifact.
- iOS uses `com.digentra.classroom` as `ios.bundleIdentifier`.
- Android uses `com.digentra.classroom` as `android.package`.
- `runtimeVersion.policy=appVersion` ties native runtime compatibility to the
  release version.
- `ios.infoPlist.ITSAppUsesNonExemptEncryption=false` documents that the app
  does not add custom non-exempt encryption.
- `android.permissions=[]` keeps native permissions explicit and minimal unless
  a feature genuinely needs more.

## Preview and Production Identity Isolation

Preview and production builds must never share deep-link, native application, or
session-keychain identity:

- production uses `EXPO_PUBLIC_MOBILE_APP_VARIANT=production`,
  `digentraclassroom`, `com.digentra.classroom`, and
  `digentra.enterprise.session.production.v1`.
- preview uses `EXPO_PUBLIC_MOBILE_APP_VARIANT=preview`,
  `digentraclassroompreview`, `com.digentra.classroom.preview`, and
  `digentra.enterprise.session.preview.v1`.
- `EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE` must match the active app
  variant. Production builds fail closed if they are configured with the preview
  keychain service.
- EAS profile env, Expo native config, runtime app config, and release evidence
  must agree on the same variant.

## EAS Profiles

- `eas.json` pins the EAS CLI policy with `cli.version`.
- `build.preview` creates internal tester artifacts and points at the staging
  HTTPS API origin.
- `build.production` enables auto-incremented store builds, uses the production
  channel, points `EXPO_PUBLIC_API_BASE_URL` at the production HTTPS API origin,
  points `EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL` at the production IdP handoff
  URL, and keeps `ENTERPRISE_STATE_BACKEND=postgres`.
- Mobile builds must keep `REQUIRE_ENTERPRISE_SESSION=true`,
  `REQUIRE_SIGNED_ENTERPRISE_SESSION=true`,
  `REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH=true`, and
  `REQUIRE_TENANT_HEADER=true`, matching the API and Cloudflare edge contracts.
  SSO handoff must submit a provider-issued JWT to the enterprise API; mobile
  clients must not mint identity claims locally.

## Secret Boundary

Do not put server secrets in `app.json`, `eas.json`, or any `EXPO_PUBLIC_`
variable. `DATABASE_URL`, `DATABASE_MIGRATION_URL`, `OPENAI_API_KEY`, and
`FAL_KEY` stay server-side in the deployment secret manager. Mobile clients only
receive public runtime configuration such as `EXPO_PUBLIC_API_BASE_URL` and
`EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL`.

## Native Storage and Offline Data

Mobile builds must not store provider secrets, database credentials, access
tokens, tenant exports, AI payloads, or sensitive offline classroom records in
AsyncStorage or other plaintext client storage. Sensitive offline support stays
disabled until a separate encrypted offline data design is approved.
Generated resource history is treated as sensitive classroom content too:
production enterprise builds purge the legacy AsyncStorage history key and keep
resource history authoritative through the PostgreSQL-backed enterprise API
until an encrypted, tenant-bound, expiring offline cache is approved.

`enterpriseMobileReleaseReadiness` records the current policy:

- `asyncStorageAllowedForSensitiveData=false`
- `browserPersistentTokenStorageAllowed=false`
- `sensitiveOfflineStorageAllowed=false`
- native secure storage is required before sensitive offline support
- native runtime session secrets require Expo SecureStore on iOS/Android
- Android Auto Backup must exclude SecureStore material
- `EXPO_PUBLIC_ENTERPRISE_SESSION_ID`, provider keys, and database URLs are
  forbidden client storage keys
- the browser runtime must not persist bearer session tokens in `localStorage`

## Native Secure Session Storage

Native mobile builds must use Expo SecureStore for runtime enterprise session
secrets:

- `expo-secure-store` is installed and wired through the Expo config plugin.
- The plugin keeps `configureAndroidBackup=true`, so SecureStore material is
  excluded from Android Auto Backup by the generated native configuration.
- The runtime stores session id and bearer session token in SecureStore on
  native platforms, using a build-profile-specific keychain service:
  `digentra.enterprise.session.production.v1` for production and
  `digentra.enterprise.session.preview.v1` for preview.
- Runtime session ids and bearer session tokens must pass the bounded
  header-safe allow-list before native persistence, SecureStore restore, or
  `x-digentra-session-*` header emission.
- Browser web fallback may persist the non-secret session id, but must not
  persist bearer session tokens in `localStorage`.
- On expired sessions, policy exception expiry, or privileged session anomaly,
  the runtime clears both in-memory and SecureStore-backed session material
  before re-authentication.
- Store release evidence must include `nativeSecureSessionStorageReview` with
  reviewer, timestamp, SecureStore requirement, disabled browser persistent
  token storage, and Android backup exclusion.

## Native Network Transport

Production mobile builds must reject plaintext or exception-based network
transport before store promotion:

- Android cleartext traffic is disabled through the `expo-build-properties`
  plugin with `android.usesCleartextTraffic=false`.
- iOS App Transport Security keeps `NSAllowsArbitraryLoads=false`,
  `NSAllowsLocalNetworking=false`, and an empty `NSExceptionDomains` map.
- Production API origins must remain HTTPS and must not use localhost,
  loopback, or `.example` demo hostnames.
- Store release evidence must include `networkTransportReview` with reviewer,
  timestamp, Android cleartext status, iOS arbitrary-load status, local-network
  status, and ATS exception-domain status.

## Production Auth Flow

Production mobile builds must require the same enterprise session and tenant
header model as web and Cloudflare:

- `REQUIRE_ENTERPRISE_SESSION=true`
- `REQUIRE_SIGNED_ENTERPRISE_SESSION=true`
- `REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH=true`
- `REQUIRE_ENTERPRISE_SSO_JWT=true`
- `REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM=true`
- `REQUIRE_TENANT_HEADER=true`
- no demo session bootstrap in production
- no public bundled tenant, actor, or session identifiers
- invitation and SSO flows must use the shared enterprise API contract, with SSO
  sessions created only from server-verified IdP JWT claims
- SSO callback screens must complete backend session exchange before persisting
  tenant account selection or allowing workspace navigation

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
- mobile app variant
- app scheme
- iOS bundle identifier
- Android package name
- secure storage keychain service
- App Store Connect build number
- Play Console version code
- release channel
- runtimeVersion policy
- production API origin
- privacy manifest review
- signed artifact checksum
- rollback target
- network transport policy review
- native secure session storage review
- high-risk session recovery runbook
- policy exception expiry review evidence

Production/cutover gates must set
`REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE=true` and
`MOBILE_STORE_RELEASE_EVIDENCE_PATH=work/mobile-store-release-evidence.json`.
The JSON artifact must stay under `work/`, use schema
`digentra-mobile-store-release-evidence-v1`, and contain:

- `easBuildId`
- `gitCommitSha`
- `appIdentity.mobileAppVariant=production`
- `appIdentity.appScheme=digentraclassroom`
- `appIdentity.iosBundleIdentifier=com.digentra.classroom`
- `appIdentity.androidPackage=com.digentra.classroom`
- `appIdentity.secureStoreKeychainService=digentra.enterprise.session.production.v1`
- `appStoreConnectBuildNumber`
- `playConsoleVersionCode`
- `releaseChannel=production`
- `runtimeVersionPolicy=appVersion`
- `productionApiOrigin`
- `privacyManifestReview.reviewed=true`
- `signedArtifactChecksum=sha256:<64 hex chars>`
- production `rollbackTarget`
- `networkTransportReview.reviewed=true`
- `networkTransportReview.androidCleartextTrafficAllowed=false`
- `networkTransportReview.iosArbitraryLoadsAllowed=false`
- `networkTransportReview.iosLocalNetworkingAllowed=false`
- `networkTransportReview.atsExceptionDomainsAllowed=false`
- `nativeSecureSessionStorageReview.reviewed=true`
- `nativeSecureSessionStorageReview.nativeSecureStoreRequiredForSessionTokens=true`
- `nativeSecureSessionStorageReview.browserPersistentTokenStorageAllowed=false`
- `nativeSecureSessionStorageReview.androidAutoBackupExcludesSecureStore=true`
- reviewed high-risk session recovery runbook path under `docs/`
- policy exception expiry screenshot evidence path/checksum under `work/e2e/`
- owner approval with `approvedBy`, `approvedAt`, and `CHG-*` ticket

The manifest must not contain database URLs, provider keys, tokens, passwords,
private keys, or other secret material. `npm run verify:mobile-release` validates
the manifest when the production release gate requires it.

## Verification

- `npm run verify:mobile-release` checks the Expo app identity, EAS preview and
  production profiles, public API origin policy, secret boundary, native storage
  policy, production auth flow, network failure states, store release evidence,
  and readiness gate wiring.
- `npm run verify:enterprise` and
  `ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://... npm run verify:enterprise:postgres`
  include the mobile release contract as a required production readiness check.
