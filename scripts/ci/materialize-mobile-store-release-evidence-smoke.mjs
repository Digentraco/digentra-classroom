import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const evidencePath = process.env.MOBILE_STORE_RELEASE_EVIDENCE_PATH?.trim() ||
  "work/mobile-store-release-evidence-smoke.json";
const absoluteEvidencePath = path.isAbsolute(evidencePath)
  ? path.normalize(evidencePath)
  : path.resolve(rootDir, evidencePath);
const workRoot = path.join(rootDir, "work");
const workRelativePath = path.relative(workRoot, absoluteEvidencePath);

if (workRelativePath.startsWith("..") || path.isAbsolute(workRelativePath)) {
  throw new Error("Mobile store release evidence smoke fixture must be written under work/.");
}

const evidence = {
  appIdentity: {
    androidPackage: "com.digentra.classroom",
    appScheme: "digentraclassroom",
    iosBundleIdentifier: "com.digentra.classroom",
    mobileAppVariant: "production",
    secureStoreKeychainService: "digentra.enterprise.session.production.v1"
  },
  appStoreConnectBuildNumber: "42",
  easBuildId: "eas_build_prod_smoke_42",
  gitCommitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  highRiskSessionRecoveryRunbook: {
    path: "docs/enterprise-mobile-release.md",
    reviewedAt: "2026-06-20T09:30:00.000Z"
  },
  nativeSecureSessionStorageReview: {
    androidAutoBackupExcludesSecureStore: true,
    browserPersistentTokenStorageAllowed: false,
    nativeSecureStoreRequiredForSessionTokens: true,
    reviewed: true,
    reviewedAt: "2026-06-20T09:50:00.000Z",
    reviewer: "mobile-platform-owner@digentra.example"
  },
  networkTransportReview: {
    androidCleartextTrafficAllowed: false,
    atsExceptionDomainsAllowed: false,
    iosArbitraryLoadsAllowed: false,
    iosLocalNetworkingAllowed: false,
    reviewed: true,
    reviewedAt: "2026-06-20T09:40:00.000Z",
    reviewer: "mobile-security-owner@digentra.example"
  },
  ownerApproval: {
    approvedAt: "2026-06-20T09:55:00.000Z",
    approvedBy: "release-owner@digentra.example",
    changeTicket: "CHG-1042"
  },
  playConsoleVersionCode: 42,
  policyExceptionExpiryReviewEvidence: {
    capturedAt: "2026-06-20T09:45:00.000Z",
    path: "work/e2e/enterprise-policy-exception-expiry-review.png",
    sha256: "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  },
  privacyManifestReview: {
    reviewed: true,
    reviewedAt: "2026-06-20T09:20:00.000Z",
    reviewer: "privacy-owner@digentra.example"
  },
  productionApiOrigin: "https://api.digentra.com",
  releaseChannel: "production",
  rollbackTarget: {
    easBuildId: "eas_build_prod_smoke_41",
    gitCommitSha: "cccccccccccccccccccccccccccccccccccccccc",
    releaseChannel: "production",
    runtimeVersionPolicy: "appVersion"
  },
  runtimeVersionPolicy: "appVersion",
  schema: "digentra-mobile-store-release-evidence-v1",
  signedArtifactChecksum: "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
};

await fs.mkdir(path.dirname(absoluteEvidencePath), { recursive: true });
await fs.writeFile(absoluteEvidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  ok: true,
  path: path.relative(rootDir, absoluteEvidencePath).split(path.sep).join("/"),
  schema: evidence.schema
}, null, 2));
