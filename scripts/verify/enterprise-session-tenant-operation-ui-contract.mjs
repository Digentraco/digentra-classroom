import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-session-tenant-operation-ui-report.json");
const sessionTenantOperationEvidencePath = path.join(
  rootDir,
  "work",
  "e2e",
  "enterprise-session-tenant-operation-report.json"
);

const sessionTenantOperationBehaviorEvidence = {
  scenarios: [
    {
      bodyTextMinLength: 300,
      expectedAuthFailurePaths: ["/api/enterprise/snapshot"],
      expectedEndpoints: [
        { path: "/api/enterprise/auth/demo-session", status: 201 },
        { path: "/api/enterprise/snapshot", status: 200 }
      ],
      name: "session-bootstrap-recovery",
      requireSessionBackedPath: "/api/enterprise/snapshot",
      screenshotFileName: "enterprise-session-bootstrap-recovery-school.png"
    },
    {
      bodyTextMinLength: 300,
      expectedAuthFailurePaths: ["/api/enterprise/snapshot"],
      name: "production-sso-handoff-screen",
      screenshotFileName: "enterprise-production-sso-handoff.png"
    },
    {
      bodyTextMinLength: 300,
      expectedAuthFailurePaths: [
        "/api/enterprise/auth/demo-session",
        "/api/enterprise/snapshot"
      ],
      name: "mobile-expired-session-recovery-handoff",
      requiredViewport: "390x844",
      screenshotFileName: "enterprise-mobile-expired-session-recovery-handoff.png"
    },
    {
      bodyTextMinLength: 400,
      expectedEndpoints: [
        { method: "POST", path: "/api/enterprise/auth/sso-session", status: 201 }
      ],
      forbiddenActorHeaders: ["callback_actor_spoof"],
      name: "production-sso-callback-account-picker-persistence",
      screenshotFileName: "enterprise-production-sso-callback-account-picker.png"
    },
    {
      bodyTextMinLength: 900,
      expectedEndpoints: [
        { method: "GET", path: "/api/enterprise/snapshot", status: 200 },
        { method: "POST", path: "/api/enterprise/reports/exports", status: 201 }
      ],
      name: "production-sso-step-up-access-review-handoff",
      screenshotFileName: "enterprise-production-sso-step-up-access-review.png"
    },
    {
      bodyTextMinLength: 900,
      expectedEndpoints: [
        { method: "GET", path: "/api/enterprise/snapshot", status: 200 }
      ],
      name: "policy-exception-expiry-review-handoff",
      requirePolicyExceptionSnapshotInjected: true,
      screenshotFileName: "enterprise-policy-exception-expiry-review.png"
    },
    {
      bodyTextMinLength: 200,
      expectedDenialPaths: ["/api/enterprise/snapshot"],
      name: "cross-tenant-denial-ux",
      screenshotFileName: "enterprise-cross-tenant-denial-ux.png"
    },
    {
      bodyTextMinLength: 400,
      expectedEndpoints: [
        { method: "GET", path: "/api/enterprise/audit-log", status: 200 }
      ],
      minWorkspaceModeResponses: 2,
      name: "tenant-scoped-workspace-switch",
      screenshotFileName: "enterprise-tenant-scoped-workspace-switch.png"
    },
    {
      bodyTextMinLength: 300,
      expectedEndpoints: [
        { method: "PATCH", path: "/api/enterprise/launch-operations-policy", status: 200 }
      ],
      name: "timeout-policy-tuning",
      screenshotFileName: "enterprise-timeout-policy-tuning.png"
    },
    {
      bodyTextMinLength: 200,
      expectedEndpoints: [
        {
          method: "POST",
          path: "/api/enterprise/launch-work-orders/sla-monitor",
          status: 200
        }
      ],
      name: "long-running-operation-state",
      requireInterceptedMonitor: true,
      screenshotFileName: "enterprise-long-operation-sla-monitor.png"
    },
    {
      bodyTextMinLength: 200,
      name: "long-running-operation-cancellation",
      requireInterceptedMonitor: true,
      screenshotFileName: "enterprise-long-operation-cancellation.png"
    }
  ],
  title: "Session/Tenant Operation UI",
  violationPrefix: "session_tenant_operation_ui"
};

const wiringContracts = [
  {
    file: "src/config/appConfig.ts",
    title: "Public enterprise SSO handoff configuration is explicit",
    checks: [
      {
        name: "public-sso-handoff-url-config",
        tokens: [
          "ENTERPRISE_SSO_HANDOFF_URL",
          "EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL"
        ]
      }
    ]
  },
  {
    file: "src/components/EnterpriseStatusBanner.tsx",
    title: "Enterprise status banner exposes production SSO provider handoff",
    checks: [
      {
        name: "production-sso-provider-handoff",
        tokens: [
          "Production SSO Handoff Required",
          "Production SSO provider handoff",
          "useWindowDimensions",
          "isCompactHandoff",
          "isExpiredSessionHandoff",
          "Mobile auth recovery handoff",
          "Open mobile SSO handoff",
          "compactHandoffPanel",
          "compactHandoffButton",
          "Open SSO Handoff",
          "ENTERPRISE_SSO_HANDOFF_URL",
          "Linking.openURL"
        ]
      }
    ]
  },
  {
    file: "src/app/sso-callback.tsx",
    title: "Expo route exposes production SSO callback handling",
    checks: [
      {
        name: "production-sso-callback-route",
        tokens: [
          "SsoCallbackScreen"
        ]
      }
    ]
  },
  {
    file: "src/screens/SsoCallbackScreen.tsx",
    title: "Production SSO callback screen exchanges backend session before tenant account state",
    checks: [
      {
        name: "production-sso-callback-screen",
        tokens: [
          "callbackTitle",
          "callbackState.recoveryKind",
          "openAccessReviewHandoff",
          "exchangeEnterpriseSsoCallbackSession",
          "buildEnterpriseClerkSsoExchangeInput",
          "buildEnterpriseSsoCallbackExchangeInput",
          "CLERK_SESSION_JWT_TEMPLATE",
          "shouldDisableClerkSsoCallbackForQa",
          "EXPO_PUBLIC_DISABLE_CLERK_PROVIDER",
          "useAuth",
          "getToken",
          "effectiveExchangeInput",
          "Complete Clerk sign-in before the backend can issue this workspace session.",
          "tenantAccountSelectionFromSnapshot",
          "scrubSsoCallbackUrl",
          "sanitizeEnterpriseSsoCallbackUrl(window.location.href)",
          "callbackState.recoveryMessage",
          "Open Access Review",
          "Production SSO Callback Complete",
          "Backend session active",
          "Exchange required",
          "Opaque session id is never displayed.",
          "Retry SSO Handoff"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseSsoCallbackState.ts",
    title: "Production SSO callback parser redacts provider secrets",
    checks: [
      {
        name: "production-sso-callback-safe-parser",
        tokens: [
          "buildEnterpriseSsoCallbackState",
          "buildEnterpriseClerkSsoExchangeInput",
          "buildEnterpriseSsoCallbackExchangeInput",
          "safeCompactJwt",
          "Digentra Classroom Clerk session",
          "Production SSO Callback Pending",
          "Production SSO Callback Error",
          "Production SSO Step-up Required",
          "Production SSO Access Review Required",
          "access_review_required",
          "mfa_required",
          "Account access review handoff",
          "enterpriseSsoCallbackAllowedHistoryQueryKeys",
          "enterpriseSsoCallbackHistoryParamAliases",
          "firstUrlSearchParam",
          "sanitizeEnterpriseSsoCallbackUrl",
          "[\"http:\", \"https:\"].includes(url.protocol)",
          "nextParams.set(alias.target",
          "request_id",
          "requestId",
          "tenant_id",
          "tenantId",
          "id_token",
          "idToken",
          "invalid_state",
          "The identity provider callback state could not be verified.",
          "Backend session exchange is still required before this workspace can continue."
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseSsoCallbackState.test.ts",
    title: "Production SSO callback URL sanitizer is regression tested",
    checks: [
      {
        name: "production-sso-callback-url-scrub-tests",
        tokens: [
          "keeps callback session parameters out of client runtime authority",
          "builds a backend-only SSO exchange payload from safe callback claims",
          "does not exchange failed callbacks or malformed token payloads",
          "builds a backend-only exchange payload from an active Clerk session JWT",
          "does not exchange Clerk session tokens for failed callbacks or malformed JWTs",
          "keeps only allow-listed callback history parameters",
          "raw_actor_claim",
          "raw_user_claim",
          "raw_authorization_code",
          "raw_access_token",
          "raw_nested_token",
          "raw_unknown_secret",
          "teacher@example.edu",
          "raw_fragment_token",
          "falls back when callback history cleanup receives a non-HTTP URL",
          "javascript:alert('raw_access_token')",
          "not.toContain(\"#\")"
        ]
      }
    ]
  },
  {
    file: "src/screens/AccessControlScreen.tsx",
    title: "Access Control exposes SSO access review handoff evidence",
    checks: [
      {
        name: "sso-account-access-review-handoff",
        tokens: [
          "useLocalSearchParams",
          "safeRouteEvidence",
          "SSO account access review handoff",
          "IdP gated",
          "Review account assignment, privileged roles, active sessions, and open findings",
          "Request evidence pending",
          "enterpriseSessionSecuritySummary",
          "buildEnterpriseDeviceRevocationQueue",
          "Device Trust & Re-auth Policy",
          "Session Risk & Device Revocation Queue",
          "IdP policy exception review",
          "Request policy exception approval for",
          "Approve session policy exception for",
          "Reject session policy exception for",
          "Policy exception approval",
          "exception expired",
          "mobile recovery",
          "Review device revoke for",
          "Export Access Review Evidence",
          "access_review_evidence",
          "Access review evidence export was created with session risk, device trust, and re-auth policy evidence."
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseSessionSecurityPolicy.ts",
    title: "Shared enterprise session security policy normalizes device trust and re-auth evidence",
    checks: [
      {
        name: "session-device-trust-reauth-policy",
        tokens: [
          "enterpriseDeviceTrustLevelFromDeviceName",
          "enterpriseSessionRequiresReauth",
          "enterpriseSessionNeedsDeviceTrustReview",
          "enterpriseSessionSecuritySummary",
          "buildEnterpriseSessionRiskAssessment",
          "buildEnterpriseDeviceRevocationQueue",
          "riskScore",
          "idpPolicyException",
          "approvedPolicyExceptionId",
          "expiredPolicyExceptionId",
          "expired_policy_exception",
          "policyExceptionsPending",
          "policyExceptionsApproved",
          "policyExceptionsExpired",
          "untrustedDevices",
          "reauthDue"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseSessionPolicyExceptionApprovals.ts",
    title: "Shared session policy exception approval workflow creates review evidence",
    checks: [
      {
        name: "session-policy-exception-approval-workflow",
        tokens: [
          "applySessionPolicyExceptionApproval",
          "applySessionPolicyExceptionApprovalStatus",
          "session_policy_exception_approval",
          "session.policy_exception.requested",
          "session.policy_exception.reviewed",
          "exceptionExpiresAt",
          "mobileRecoveryRequired",
          "privilegedSession",
          "Privileged session anomaly requires approval"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiOperations.ts",
    title: "Client API supports session policy exception approval operations",
    checks: [
      {
        name: "client-session-policy-exception-api",
        tokens: [
          "createEnterpriseSessionPolicyExceptionApproval",
          "updateEnterpriseSessionPolicyExceptionApproval",
          "/policy-exception-approvals",
          "/session-policy-exceptions/"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLearningOperationsRoutes.ts",
    title: "Backend routes protect session policy exception approvals",
    checks: [
      {
        name: "route-session-policy-exception-approval",
        tokens: [
          "/api/enterprise/sessions/:id/policy-exception-approvals",
          "/api/enterprise/session-policy-exceptions/:id/status",
          "sessionPolicyExceptionApprovalSchema",
          "sessionPolicyExceptionApprovalStatusSchema",
          "security.manage"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/019_session_policy_exception_record_type.sql",
    title: "PostgreSQL operational records allow session policy exception evidence",
    checks: [
      {
        name: "migration-session-policy-exception-record-type",
        tokens: [
          "enterprise_operational_records_record_type_check",
          "session_policy_exception_approval",
          "-- migrate:down"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/020_session_policy_exception_index.sql",
    title: "PostgreSQL session policy exception evidence has no-downtime index",
    checks: [
      {
        name: "migration-session-policy-exception-index",
        tokens: [
          "CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_session_policy_exception_idx",
          "record_type = 'session_policy_exception_approval'",
          "DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_session_policy_exception_idx"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAccessReview.ts",
    title: "Backend access review generates device trust and re-auth policy findings",
    checks: [
      {
        name: "backend-access-review-device-trust-findings",
        tokens: [
          "Active session is due for enterprise re-authentication.",
          "Active session is on an",
          "Require device trust attestation or revoke the session before access review attestation.",
          "enterpriseSessionRequiresReauth",
          "enterpriseSessionNeedsDeviceTrustReview"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseReportExport.ts",
    title: "Backend report export supports access review evidence handoff",
    checks: [
      {
        name: "backend-access-review-evidence-export",
        tokens: [
          "access_review_evidence",
          "recordCountForAccessReviewEvidence",
          "buildEnterpriseDeviceRevocationQueue",
          "input.periodStart",
          "input.periodEnd"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseApiSchemas.ts",
    title: "Report export API accepts access review evidence exports",
    checks: [
      {
        name: "api-schema-access-review-evidence-export",
        tokens: [
          "access_review_evidence"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiRuntime.ts",
    title: "Enterprise runtime clears expired production sessions",
    checks: [
      {
        name: "runtime-expired-session-handoff",
        tokens: [
          "isEnterpriseSessionFailure",
          "clearRuntimeEnterpriseSessionId",
          "persistRuntimeEnterpriseActorId",
          "requestSessionId && !ENTERPRISE_SESSION_ID"
        ]
      },
      {
        name: "runtime-tenant-account-persistence",
        tokens: [
          "getRuntimeEnterpriseTenantId",
          "persistRuntimeEnterpriseTenantAccountSelection",
          "restoreRuntimeEnterpriseTenantAccountSelection",
          "x-digentra-tenant-id"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseTenantAccountPersistence.ts",
    title: "Tenant account persistence stores bounded non-secret tenant metadata",
    checks: [
      {
        name: "tenant-account-persistence",
        tokens: [
          "enterpriseTenantAccountStorageKey",
          "normalizeEnterpriseTenantAccountSelection",
          "tenantAccountSelectionFromSnapshot",
          "AsyncStorage",
          "tenantId"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseStoreActionUtils.ts",
    title: "Enterprise store maps auth and tenant errors to operator-safe messages",
    checks: [
      {
        name: "operator-safe-auth-denial-messages",
        tokens: [
          "Enterprise session expired or is missing",
          "Access denied for this tenant workspace",
          "Operation was cancelled before completion"
        ]
      }
    ]
  },
  {
    file: "src/screens/WorkspaceScreen.tsx",
    title: "Workspace switcher renders tenant switch audit trail and persisted account picker",
    checks: [
      {
        name: "tenant-switch-audit-trail",
        tokens: [
          "Tenant switch audit trail",
          "workspace.mode.updated",
          "previousMode",
          "toMode",
          "Last switch",
          "Request"
        ]
      },
      {
        name: "multi-tenant-account-picker-persistence",
        tokens: [
          "Multi-tenant account picker",
          "tenantAccountSelectionFromSnapshot",
          "selectTenantAccount",
          "clearTenantAccountSelection",
          "Active API tenant header"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseLocalSettingsUpdates.ts",
    title: "Local workspace mode updates write tenant audit metadata",
    checks: [
      {
        name: "local-tenant-switch-audit-metadata",
        tokens: [
          "workspace.mode.updated",
          "previousMode",
          "toMode",
          "tenantId",
          "tenantName"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseWorkspaceSettingsMutation.ts",
    title: "Server workspace mode updates write tenant audit metadata",
    checks: [
      {
        name: "server-tenant-switch-audit-metadata",
        tokens: [
          "workspaceModeUpdatedAuditMetadata",
          "previousMode",
          "toMode",
          "tenantId",
          "tenantName"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchOperations.ts",
    title: "Launch SLA monitor enforces server-side timeout with failed digest evidence",
    checks: [
      {
        name: "server-side-launch-sla-monitor-timeout",
        tokens: [
          "LaunchSlaMonitorTimeoutError",
          "resolveLaunchSlaMonitorTimeoutMs",
          "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
          "withLaunchSlaMonitorTimeout",
          "status: \"failed\"",
          "failureReason: \"server_timeout\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Repository mirrors failed launch SLA monitor digest before timeout response",
    checks: [
      {
        name: "timeout-digest-postgres-mirror",
        tokens: [
          "LaunchSlaMonitorTimeoutError",
          "maybeMirrorEnterpriseOperationalResultToPostgres(error.result)",
          "resolveLaunchSlaMonitorTimeoutMs"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLaunchOperationsRoutes.test.ts",
    title: "Launch operations route returns service unavailable for monitor timeout",
    checks: [
      {
        name: "route-launch-monitor-timeout-503",
        tokens: [
          "returns service unavailable when the launch SLA monitor times out server-side",
          "service_unavailable",
          "Launch SLA monitor exceeded server-side timeout"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiOperations.ts",
    title: "Enterprise long-running operations accept abort signals",
    checks: [
      {
        name: "launch-monitor-abort-signal",
        tokens: [
          "options: { signal?: AbortSignal }",
          "signal: options.signal",
          "AbortError"
        ]
      }
    ]
  },
  {
    file: "src/screens/AdminCommandCenterScreen.tsx",
    title: "Admin Command Center exposes long-running operation cancellation",
    checks: [
      {
        name: "admin-long-operation-cancel-affordance",
        tokens: [
          "longOperationNotice",
          "Cancel SLA Monitor Wait",
          "SLA monitor wait was cancelled.",
          "Refresh Admin Center to reconcile",
          "6h Timeout Policy",
          "Launch timeout policy was tightened to 6 hours with notifications."
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs session, tenant, and operation UI resilience contract",
    checks: [
      {
        name: "production-readiness-session-tenant-operation-ui",
        tokens: [
          "verify:enterprise-session-tenant-operation-ui",
          "enterprise-session-tenant-operation-ui",
          "Session, tenant, and long-running operation UI resilience"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records session, tenant, and operation UI resilience",
    checks: [
      {
        name: "baseline-session-tenant-operation-ui",
        tokens: [
          "npm run verify:enterprise-session-tenant-operation-ui",
          "npm run test:e2e:enterprise-session-tenant-operation",
          "Web session, tenant, and long-running operation resilience",
          "session recovery, tenant-scoped workspace switching, and long-running admin operation",
          "Web auth denial and operation cancellation hardening",
          "cross-tenant denial UX, expired-session auth handoff, and long-running cancellation",
          "Web SSO handoff tenant audit timeout tuning",
          "production SSO provider handoff, tenant switch audit trail, and launch timeout policy tuning",
          "Backend launch SLA monitor timeout enforcement",
          "server-side launch SLA monitor timeout, failed digest evidence, and 503 route handling",
          "Web SSO callback account persistence",
          "production IdP callback and error screens plus multi-tenant account picker persistence",
          "Web SSO step-up access review handoff",
          "production IdP step-up/MFA recovery states and account access review handoff coverage",
          "Web IdP device trust access review evidence",
          "IdP device-trust and session re-auth policy evidence plus access review evidence export handoff coverage",
          "Web session risk device revocation queue",
          "production session risk scoring, device revocation queue, and IdP policy exception review coverage",
          "Session policy exception approval workflow",
          "security-owner approval workflow, anomaly notifications, audit evidence, and PostgreSQL operational records for session policy exceptions",
          "Web policy exception expiry review E2E",
          "screenshot-backed SSO access review coverage for expired device trust exceptions, mobile recovery evidence",
          "Web mobile auth recovery handoff E2E",
          "mobile viewport expired-session SSO handoff coverage with compact recovery banner layout"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-session-tenant-operation-ui",
    "node scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-session-tenant-operation",
    "node scripts/e2e/enterprise-session-tenant-operation-sweep.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

async function nonEmptyFileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);

    return stat.isFile() && stat.size > 0;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function violationName(suffix) {
  return `${sessionTenantOperationBehaviorEvidence.violationPrefix}_${suffix}`;
}

function findScenario(report, scenario) {
  return report?.results?.find((result) => result?.name === scenario.name);
}

function responseMatches(response, expected) {
  return (
    response?.path === expected.path &&
    (expected.method === undefined || response.method === expected.method) &&
    (expected.status === undefined || Number(response.status) === expected.status)
  );
}

export function validateSessionTenantOperationUiBehaviorEvidence(
  report,
  {
    screenshotExists = () => Boolean(true)
  } = {}
) {
  const violations = [];

  if (report?.ok !== true) {
    violations.push(violationName("e2e_report_not_ok"));
  }

  for (const scenario of sessionTenantOperationBehaviorEvidence.scenarios) {
    const result = findScenario(report, scenario);

    if (!result) {
      violations.push(violationName(`${scenario.name}_missing`));
      continue;
    }

    if (!Array.isArray(result.responseIssues)) {
      violations.push(violationName(`${scenario.name}_response_evidence_missing`));
    } else if (result.responseIssues.length > 0) {
      violations.push(violationName(`${scenario.name}_response_issues_present`));
    }

    if (!Array.isArray(result.consoleMessages)) {
      violations.push(violationName(`${scenario.name}_console_evidence_missing`));
    } else if (result.consoleMessages.length > 0) {
      violations.push(violationName(`${scenario.name}_console_issues_present`));
    }

    if (!Array.isArray(result.tenantHeaderIssues)) {
      violations.push(violationName(`${scenario.name}_tenant_header_evidence_missing`));
    } else if (result.tenantHeaderIssues.length > 0) {
      violations.push(violationName(`${scenario.name}_tenant_header_issues_present`));
    }

    if ((result.bodyTextLength ?? 0) < scenario.bodyTextMinLength) {
      violations.push(violationName(`${scenario.name}_body_text_too_short`));
    }

    if (
      typeof result.screenshotPath !== "string" ||
      !result.screenshotPath.endsWith(scenario.screenshotFileName)
    ) {
      violations.push(violationName(`${scenario.name}_screenshot_path_mismatch`));
    } else if (!screenshotExists(result.screenshotPath)) {
      violations.push(violationName(`${scenario.name}_screenshot_missing`));
    }

    if (scenario.requiredViewport && result.viewport !== scenario.requiredViewport) {
      violations.push(violationName(`${scenario.name}_viewport_mismatch`));
    }

    if (
      scenario.requireSessionBackedPath &&
      !result.responses?.some(
        (response) =>
          response.path === scenario.requireSessionBackedPath &&
          Number(response.status) === 200 &&
          Boolean(response.sessionHeader)
      )
    ) {
      violations.push(violationName(`${scenario.name}_session_backed_response_missing`));
    }

    if (scenario.requireInterceptedMonitor && result.interceptedMonitor !== true) {
      violations.push(violationName(`${scenario.name}_intercepted_monitor_missing`));
    }

    if (
      scenario.requirePolicyExceptionSnapshotInjected &&
      result.policyExceptionSnapshotInjected !== true
    ) {
      violations.push(violationName(`${scenario.name}_policy_exception_snapshot_missing`));
    }

    const missingEndpoints = (scenario.expectedEndpoints ?? []).filter(
      (expected) => !result.responses?.some((response) => responseMatches(response, expected))
    );
    if (missingEndpoints.length > 0) {
      violations.push(violationName(`${scenario.name}_expected_endpoint_missing`));
    }

    const missingAuthFailurePaths = (scenario.expectedAuthFailurePaths ?? []).filter(
      (expectedPath) =>
        !result.expectedAuthFailures?.some(
          (response) => response.path === expectedPath && Number(response.status) === 401
        )
    );
    if (missingAuthFailurePaths.length > 0) {
      violations.push(violationName(`${scenario.name}_expected_auth_failure_missing`));
    }

    const missingDenialPaths = (scenario.expectedDenialPaths ?? []).filter(
      (expectedPath) =>
        !result.expectedDenials?.some(
          (response) => response.path === expectedPath && Number(response.status) === 403
        )
    );
    if (missingDenialPaths.length > 0) {
      violations.push(violationName(`${scenario.name}_expected_denial_missing`));
    }

    if (
      scenario.minWorkspaceModeResponses &&
      (result.workspaceModeResponses?.filter(
        (response) =>
          response.path === "/api/enterprise/workspace-mode" &&
          response.method === "POST" &&
          Number(response.status) === 200
      ).length ?? 0) < scenario.minWorkspaceModeResponses
    ) {
      violations.push(violationName(`${scenario.name}_workspace_mode_evidence_missing`));
    }

    const forbiddenActorHeaders = scenario.forbiddenActorHeaders ?? [];
    const leakedActorHeader = result.responses?.some((response) =>
      forbiddenActorHeaders.includes(response.actorHeader)
    );
    if (leakedActorHeader) {
      violations.push(violationName(`${scenario.name}_forbidden_actor_header_present`));
    }
  }

  return violations;
}

export function assertSessionTenantOperationUiBehaviorEvidence(report, options = {}) {
  const violations = validateSessionTenantOperationUiBehaviorEvidence(report, options);

  if (violations.length > 0) {
    throw new Error(`Session/Tenant Operation UI behavior failed: ${violations.join(", ")}`);
  }
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/giu, "[redacted]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [redacted]")
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/giu, "Basic [redacted]")
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/giu, "$1=[redacted]");
}

function fileBackedBehaviorEnv() {
  return {
    ...process.env,
    CI: "true",
    ENTERPRISE_STATE_BACKEND: "file",
    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "false"
  };
}

function runPackageScript(scriptName) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: fileBackedBehaviorEnv(),
    maxBuffer: 1024 * 1024 * 20
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal
  };
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function readJson(filePath) {
  const contents = await readText(filePath);

  if (!contents) {
    return undefined;
  }

  return JSON.parse(contents);
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const sessionTenantOperationUiSweepRun = runPackageScript("test:e2e:enterprise-session-tenant-operation");
  const sessionTenantOperationEvidence = await readJson(sessionTenantOperationEvidencePath);
  const behaviorViolations = validateSessionTenantOperationUiBehaviorEvidence(
    sessionTenantOperationEvidence,
    {
      screenshotExists: nonEmptyFileExists
    }
  );

  pushResult(
    results,
    "session-tenant-operation-ui-runtime-behavior-evidence",
    "Session/Tenant Operation UI verifier validates runtime browser evidence for session recovery, SSO handoff/callback, tenant denial/switching, access review, timeout tuning, and long-operation cancellation",
    sessionTenantOperationUiSweepRun.exitCode === 0 &&
      !sessionTenantOperationUiSweepRun.signal &&
      !sessionTenantOperationUiSweepRun.error &&
      behaviorViolations.length === 0,
    {
      ...sessionTenantOperationUiSweepRun,
      behaviorEvidence: sessionTenantOperationBehaviorEvidence,
      behaviorReportPath: sessionTenantOperationEvidencePath,
      behaviorViolations,
      observedScenarioNames:
        sessionTenantOperationEvidence?.results?.map((result) => result.name) ?? [],
      requiredScript: "test:e2e:enterprise-session-tenant-operation"
    }
  );

  for (const contract of wiringContracts) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: absolutePath
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  pushResult(
    results,
    "session-tenant-operation-ui-sweep-e2e",
    "Session/Tenant Operation UI verifier executes the SSO, tenant-switch, access-review, timeout, and long-operation browser sweep",
    sessionTenantOperationUiSweepRun.exitCode === 0 &&
      !sessionTenantOperationUiSweepRun.signal &&
      !sessionTenantOperationUiSweepRun.error,
    {
      ...sessionTenantOperationUiSweepRun,
      requiredScript: "test:e2e:enterprise-session-tenant-operation"
    }
  );

  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      {
        actualCommand,
        expectedCommand
      }
    );
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        })),
        ok: report.ok,
        reportPath
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exit(1);
  });
}
