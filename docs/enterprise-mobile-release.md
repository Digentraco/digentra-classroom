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

## Verification

- `npm run verify:mobile-release` checks the Expo app identity, EAS preview and
  production profiles, public API origin policy, secret boundary, and readiness
  gate wiring.
- `npm run verify:enterprise` and
  `DATABASE_URL=postgres://... npm run verify:enterprise:postgres` include the
  mobile release contract as a required production readiness check.
