import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-object-authorization-report.json");
export const objectAuthorizationBehaviorTestFiles = [
  "server/enterprise/enterpriseAssignmentDelivery.test.ts",
  "server/enterprise/enterpriseApprovalWorkflow.test.ts",
  "server/enterprise/enterpriseTemplateVersioning.test.ts",
  "server/enterprise/enterpriseDataExportWorkflow.test.ts",
  "server/enterprise/enterpriseDataSubjectRequestMutation.test.ts",
  "server/enterprise/enterpriseRosterImport.test.ts",
  "server/enterprise/enterpriseRbacMutation.test.ts",
  "server/enterprise/enterpriseAccessReview.test.ts",
  "server/enterprise/enterpriseRepository.test.ts",
  "server/enterprise/enterpriseOperationalStatusMutation.test.ts",
  "server/enterprise/enterprisePolicyViolationWorkflow.test.ts",
  "server/enterprise/enterpriseLaunchWorkOrderMutation.test.ts",
  "server/enterprise/enterpriseIncidentMutation.test.ts",
  "server/enterprise/enterpriseInvitationAcceptance.test.ts",
  "server/enterprise/enterpriseDemoSession.test.ts",
  "server/enterprise/enterpriseSsoSessionPipeline.test.ts",
  "server/enterprise/enterpriseSessionRevocation.test.ts",
  "server/enterprise/enterpriseCompliancePolicyMutation.test.ts",
  "server/enterprise/enterpriseOrganizationUnitMutation.test.ts"
];

export const objectAuthorizationSurfaces = [
  {
    file: "server/enterprise/enterpriseAssignmentDelivery.ts",
    title: "Assignment delivery mutations re-authorize the target assignment",
    checks: [
      {
        name: "assignment-baseline-scope",
        tokens: [
          "runAssignmentDeliveryUpdateWorkflow",
          "const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot",
          "snapshot: baselineSnapshot"
        ]
      },
      {
        name: "assignment-resolver-tenant-assertion",
        tokens: [
          "function resolveAssignmentDeliverySource",
          "input.assertTenantScoped(input.actor, assignment.tenantId)"
        ]
      },
      {
        name: "assignment-live-state-reauthorization",
        tokens: [
          "const liveSnapshot = input.baseSnapshot",
          "const liveSource = resolveAssignmentDeliverySource",
          "snapshot: liveSnapshot",
          "entityId: liveSource.assignment.id"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApprovalWorkflow.ts",
    title: "Approval status mutations re-authorize the approval record",
    checks: [
      {
        name: "approval-baseline-object-check",
        tokens: [
          "runApprovalStatusUpdateWorkflow",
          "const existingApproval = baselineSnapshot.approvals.find",
          "input.dependencies.assertTenantScoped(input.actor, existingApproval.tenantId)",
          "assertApprovalStatusTransitionAllowed(existingApproval, status)"
        ]
      },
      {
        name: "approval-live-state-reauthorization",
        tokens: [
          "const liveApproval = liveSnapshot.approvals.find",
          "input.dependencies.assertTenantScoped(input.actor, liveApproval.tenantId)",
          "assertApprovalStatusTransitionAllowed(liveApproval, status)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateVersioning.ts",
    title: "Template version mutations re-authorize template ownership",
    checks: [
      {
        name: "template-version-create-baseline-check",
        tokens: [
          "runTemplateVersionCreationWorkflow",
          "const template = baselineSnapshot.templates.find",
          "input.dependencies.assertTenantScoped(input.actor, template.tenantId)"
        ]
      },
      {
        name: "template-rollback-baseline-check",
        tokens: [
          "runTemplateVersionRollbackWorkflow",
          "const template = baselineSnapshot.templates.find",
          "input.dependencies.assertTenantScoped(input.actor, template.tenantId)"
        ]
      },
      {
        name: "template-rollback-live-state-reauthorization",
        tokens: [
          "const liveTemplate = liveSnapshot.templates.find",
          "input.dependencies.assertTenantScoped(input.actor, liveTemplate.tenantId)",
          "templateId = liveTemplate.id"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataExportWorkflow.ts",
    title: "Data export requests verify exported subjects and units",
    checks: [
      {
        name: "data-export-baseline-and-live-scope",
        tokens: [
          "runDataExportRequestWorkflow",
          "snapshot: baselineSnapshot",
          "snapshot: liveSnapshot",
          "assertDataExportScopeAllowed"
        ]
      },
      {
        name: "data-export-student-and-unit-tenant-checks",
        tokens: [
          "input.assertTenantScoped(input.actor, student.tenantId ?? input.snapshot.tenant.id)",
          "input.assertTenantScoped(input.actor, unit.tenantId ?? input.snapshot.tenant.id)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataSubjectRequestMutation.ts",
    title: "Data subject request mutations re-authorize student/request ownership",
    checks: [
      {
        name: "dsr-create-student-baseline-and-live-check",
        tokens: [
          "runDataSubjectRequestCreationWorkflow",
          "const student = findStudentOrThrow(baselineSnapshot, validatedRequest.studentId)",
          "student.tenantId ?? baselineSnapshot.tenant.id",
          "const liveStudent = findStudentOrThrow(liveSnapshot, validatedRequest.studentId)",
          "liveStudent.tenantId ?? liveSnapshot.tenant.id"
        ]
      },
      {
        name: "dsr-update-request-baseline-and-live-check",
        tokens: [
          "runDataSubjectRequestStatusUpdateWorkflow",
          "const request = findDataSubjectRequestOrThrow(baselineSnapshot, validatedRequest.id)",
          "input.dependencies.assertTenantScoped(input.actor, request.tenantId)",
          "const liveRequest = findDataSubjectRequestOrThrow",
          "input.dependencies.assertTenantScoped(input.actor, liveRequest.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRosterImport.ts",
    title: "Roster import and sync jobs re-authorize tenant/job ownership",
    checks: [
      {
        name: "roster-import-tenant-baseline-and-live-check",
        tokens: [
          "runRosterImportWorkflow",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id)",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id)"
        ]
      },
      {
        name: "roster-sync-upsert-job-baseline-and-live-check",
        tokens: [
          "runRosterSyncJobUpsertWorkflow",
          "input.dependencies.assertTenantScoped(input.actor, currentJob.tenantId)",
          "const liveExistingJob = request.id",
          "input.dependencies.assertTenantScoped(input.actor, liveExistingJob.tenantId)"
        ]
      },
      {
        name: "roster-sync-run-job-baseline-and-live-check",
        tokens: [
          "runRosterSyncJobWorkflow",
          "const currentJob = assertRosterSyncJobRunnable",
          "input.dependencies.assertTenantScoped(input.actor, currentJob.tenantId)",
          "const job = assertRosterSyncJobRunnable",
          "input.dependencies.assertTenantScoped(input.actor, job.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRbacMutation.ts",
    title: "RBAC user role mutations re-authorize staff ownership",
    checks: [
      {
        name: "rbac-user-roles-baseline-and-live-check",
        tokens: [
          "runUserRolesUpdateWorkflow",
          "const currentTeacher = baselineSnapshot.teachers.find",
          "currentTeacher.tenantId ?? baselineSnapshot.tenant.id",
          "const liveTeacher = liveSnapshot.teachers.find",
          "liveTeacher.tenantId ?? liveSnapshot.tenant.id"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAccessReview.ts",
    title: "Access review mutations re-authorize tenant/review ownership",
    checks: [
      {
        name: "access-review-create-tenant-baseline-and-live-check",
        tokens: [
          "runAccessReviewCreationWorkflow",
          "assertAccessReviewSnapshotTenantScoped(",
          "baselineSnapshot",
          "liveSnapshot",
          "state.snapshot"
        ]
      },
      {
        name: "access-review-complete-review-baseline-and-live-check",
        tokens: [
          "runAccessReviewCompletionWorkflow",
          "const review = baselineSnapshot.accessReviews.find",
          "assertAccessReviewRecordTenantScoped(",
          "const liveReview = liveSnapshot.accessReviews.find",
          "liveReview",
          "completedReview"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Session policy exception mutations re-authorize tenant/session/approval ownership",
    checks: [
      {
        name: "session-policy-exception-create-tenant-baseline-and-live-check",
        tokens: [
          "createSessionPolicyExceptionApproval",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, baseSnapshot);",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, liveSnapshot);",
          "assertSessionPolicyExceptionSessionTenantScoped(actor, session, liveSnapshot);",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, state.snapshot);",
          "assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);"
        ]
      },
      {
        name: "session-policy-exception-review-tenant-baseline-and-live-check",
        tokens: [
          "updateSessionPolicyExceptionApproval",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, baseSnapshot);",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, liveSnapshot);",
          "assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, state.snapshot);",
          "maybeMirrorEnterpriseOperationalResultToPostgres"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOperationalStatusMutation.ts",
    title: "Operational status mutations re-authorize root snapshots and records",
    checks: [
      {
        name: "roster-import-issue-baseline-live-final-check",
        tokens: [
          "runRosterImportIssueStatusUpdateWorkflow",
          "const actor = validateOperationalStatusMutationActor(input.actor);",
          "Roster import issue baseline snapshot",
          "input.dependencies.assertTenantScoped(actor, issue.tenantId);",
          "Roster import issue live snapshot",
          "input.dependencies.assertTenantScoped(actor, liveIssue.tenantId);",
          "Persisted roster import issue snapshot"
        ]
      },
      {
        name: "admin-notification-baseline-live-final-check",
        tokens: [
          "runAdminNotificationStatusUpdateWorkflow",
          "const actor = validateOperationalStatusMutationActor(input.actor);",
          "Admin notification baseline snapshot",
          "input.dependencies.assertTenantScoped(actor, notification.tenantId);",
          "Admin notification live snapshot",
          "input.dependencies.assertTenantScoped(actor, liveNotification.tenantId);",
          "Persisted admin notification snapshot"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyViolationWorkflow.ts",
    title: "Policy violation mutations re-authorize root snapshots and records",
    checks: [
      {
        name: "policy-violation-status-baseline-live-final-check",
        tokens: [
          "runPolicyViolationStatusUpdateWorkflow",
          "const actor = validatePolicyViolationWorkflowActor(input.actor);",
          "Policy violation status baseline snapshot",
          "input.dependencies.assertTenantScoped(actor, violation.tenantId);",
          "Policy violation status live snapshot",
          "input.dependencies.assertTenantScoped(actor, liveViolation.tenantId);",
          "Persisted policy violation status snapshot"
        ]
      },
      {
        name: "policy-readiness-actor-and-child-snapshot-check",
        tokens: [
          "runPolicyReadinessHardeningWorkflow",
          "const actor = validatePolicyViolationWorkflowActor(input.actor);",
          "const note = request.note?.trim() || defaultPolicyReadinessNote(actor);",
          "input.dependencies.createPolicyViolationWorkOrders(",
          "assertPolicyReadinessSnapshotTenantScoped(",
          "updatedSnapshot",
          "finalState.snapshot"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderMutation.ts",
    title: "Launch work-order update mutations re-authorize root snapshots and records",
    checks: [
      {
        name: "launch-work-order-update-actor-baseline-live-final-check",
        tokens: [
          "runLaunchWorkOrderUpdateWorkflow",
          "const actor = validateLaunchWorkOrderMutationActor(input.actor);",
          "Launch work-order update baseline snapshot",
          "input.dependencies.assertTenantScoped(actor, workOrder.tenantId);",
          "Launch work-order update live snapshot",
          "input.dependencies.assertTenantScoped(actor, liveWorkOrder.tenantId);",
          "Persisted launch work-order update snapshot"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentMutation.ts",
    title: "Incident mutations re-authorize root snapshots and records",
    checks: [
      {
        name: "incident-create-update-actor-baseline-live-final-check",
        tokens: [
          "runEnterpriseIncidentCreationWorkflow",
          "runEnterpriseIncidentUpdateWorkflow",
          "const actor = validateEnterpriseIncidentWorkflowActor(input.actor);",
          "Enterprise incident creation baseline snapshot",
          "Enterprise incident creation live snapshot",
          "Persisted enterprise incident creation snapshot",
          "Enterprise incident update baseline snapshot",
          "input.dependencies.assertTenantScoped(actor, incident.tenantId);",
          "Enterprise incident update live snapshot",
          "input.dependencies.assertTenantScoped(actor, liveIncident.tenantId);",
          "Persisted enterprise incident update snapshot",
          "assertEnterpriseIncidentRecordTenantScoped({",
          "assertEnterpriseIncidentWorkOrderTenantScoped({"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationAcceptance.ts",
    title: "Invitation workflows re-authorize tenant, invitation, subject, and session ownership",
    checks: [
      {
        name: "invitation-create-tenant-baseline-live-final-check",
        tokens: [
          "runEnterpriseInvitationCreationWorkflow",
          "function assertInvitationSnapshotTenantScoped",
          "if (input.baseSnapshot) {",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, baselineSnapshot);",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, liveSnapshot);",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, state.snapshot);"
        ]
      },
      {
        name: "invitation-acceptance-tenant-subject-session-check",
        tokens: [
          "runInvitationAcceptanceWorkflow",
          "function assertInvitationAcceptanceSnapshotTenantScoped",
          "function assertInvitationAcceptanceRecordTenantScoped",
          "function assertInvitationAcceptanceActorTenantScoped",
          "currentTeacher && currentTeacher.tenantId !== input.contextTenantId",
          "assertInvitationAcceptanceSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertInvitationAcceptanceRecordTenantScoped(",
          "assertInvitationAcceptanceActorTenantScoped(input.context, actor);",
          "assertInvitationAcceptanceSnapshotTenantScoped(input.context, liveSnapshot);",
          "assertInvitationAcceptanceSnapshotTenantScoped(input.context, state.snapshot);"
        ]
      },
      {
        name: "invitation-revocation-tenant-baseline-live-final-check",
        tokens: [
          "runEnterpriseInvitationRevocationWorkflow",
          "const invitationId = validateEnterpriseInvitationId(input.invitationId);",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, baselineSnapshot);",
          "input.dependencies.assertTenantScoped(input.actor, invitation.tenantId);",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, liveSnapshot);",
          "input.dependencies.assertTenantScoped(input.actor, liveInvitation.tenantId);",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, state.snapshot);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDemoSession.ts",
    title: "Demo session creation re-authorizes tenant, subject, session, and actor ownership",
    checks: [
      {
        name: "demo-session-tenant-baseline-live-session-actor-check",
        tokens: [
          "runEnterpriseDemoSessionCreationWorkflow",
          "function assertEnterpriseDemoSessionSnapshotTenantScoped",
          "function assertEnterpriseDemoSessionRecordTenantScoped",
          "function assertEnterpriseDemoSessionActorTenantScoped",
          "if (input.baseSnapshot) {",
          "assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, liveSnapshot);",
          "assertEnterpriseDemoSessionRecordTenantScoped(",
          "assertEnterpriseDemoSessionActorTenantScoped(input.context, actor);",
          "assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, state.snapshot);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoSessionPipeline.ts",
    title: "SSO session creation re-authorizes tenant, subject, session, and actor ownership",
    checks: [
      {
        name: "sso-session-tenant-candidate-session-actor-check",
        tokens: [
          "runSsoSessionCreationWorkflow",
          "function assertSsoSessionSnapshotTenantScoped",
          "function assertSsoSessionCandidateTenantScoped",
          "function assertSsoSessionRecordTenantScoped",
          "function assertSsoSessionActorTenantScoped",
          "function assertSsoSessionLiveCapacityPlanCovered",
          "assertSsoSessionCandidateTenantScoped(input.contextTenantId, candidate);",
          "if (input.baseSnapshot) {",
          "assertSsoSessionSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertSsoSessionActorTenantScoped(input.context, capacityActor);",
          "assertSsoSessionRecordTenantScoped(",
          "assertSsoSessionActorTenantScoped(input.context, actor);",
          "assertSsoSessionSnapshotTenantScoped(input.context, liveSnapshot);",
          "const livePreparation = prepareSsoSessionCreation({",
          "if (livePreparation.preflightBlock) {",
          "assertSsoSessionLiveCapacityPlanCovered({",
          "livePreparation.provisioningPlan.subject",
          "assertSsoSessionSnapshotTenantScoped(input.context, state.snapshot);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionRevocation.ts",
    title: "Session revocation re-authorizes root snapshot and session ownership",
    checks: [
      {
        name: "session-revocation-tenant-baseline-live-final-check",
        tokens: [
          "runEnterpriseSessionRevocationWorkflow",
          "const actor = validateEnterpriseSessionRevocationActor(input.actor);",
          "function assertEnterpriseSessionRevocationSnapshotTenantScoped",
          "function assertEnterpriseSessionRevocationRecordTenantScoped",
          "if (input.baseSnapshot) {",
          "Session revocation baseline snapshot",
          "Session revocation baseline session",
          "Session revocation live snapshot",
          "Session revocation live session",
          "Session revocation final snapshot",
          "Session revocation final record",
          "Persisted session revocation snapshot",
          "Persisted session revocation record",
          "assertEnterpriseSessionRevocationSnapshotTenantScoped({",
          "assertEnterpriseSessionRevocationRecordTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, session.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveSession.tenantId);",
          "nextState.snapshot",
          "state.snapshot"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCompliancePolicyMutation.ts",
    title: "Compliance policy mutations re-authorize the policy rule",
    checks: [
      {
        name: "compliance-policy-rule-baseline-and-live-check",
        tokens: [
          "runCompliancePolicyRuleUpdateWorkflow",
          "const actor = validateCompliancePolicyRuleUpdateActor(input.actor);",
          "function assertCompliancePolicyRuleSnapshotTenantScoped",
          "Compliance policy rule baseline snapshot",
          "const existingRule = baselineSnapshot.compliancePolicies.find",
          "input.dependencies.assertTenantScoped(actor, existingRule.tenantId)",
          "Compliance policy rule live snapshot",
          "const liveRule = liveSnapshot.compliancePolicies.find",
          "input.dependencies.assertTenantScoped(actor, liveRule.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOrganizationUnitMutation.ts",
    title: "Organization unit mutations re-authorize the unit",
    checks: [
      {
        name: "organization-unit-baseline-and-live-check",
        tokens: [
          "runOrganizationUnitCreationWorkflow",
          "runOrganizationUnitUpdateWorkflow",
          "const actor = validateOrganizationUnitMutationActor(input.actor);",
          "function assertOrganizationUnitSnapshotTenantScoped",
          "function assertOrganizationUnitRecordTenantScoped",
          "Organization unit creation baseline snapshot",
          "Organization unit creation live snapshot",
          "Persisted organization unit creation snapshot",
          "Persisted organization unit creation record",
          "Organization unit update baseline snapshot",
          "Organization unit update live snapshot",
          "Organization unit update final record",
          "Persisted organization unit update snapshot",
          "Persisted organization unit update record",
          "const existingUnit = findOrganizationUnitOrThrow(baselineSnapshot, request.id)",
          "existingUnit.tenantId ?? baselineSnapshot.tenant.id",
          "const liveUnit = findOrganizationUnitOrThrow(liveSnapshot, request.id)",
          "liveUnit.tenantId ?? liveSnapshot.tenant.id",
          "assertOrganizationUnitSnapshotTenantScoped({",
          "assertOrganizationUnitRecordTenantScoped({"
        ]
      },
      {
        name: "organization-unit-live-capacity-check",
        tokens: [
          "assertLiveOrganizationPlanCapacity",
          "organizationUnitId: liveUnit.id",
          "snapshot: liveSnapshot"
        ]
      }
    ]
  }
];

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function fileBackedBehaviorEnv() {
  return {
    ...process.env,
    CI: "true",
    ENTERPRISE_STATE_BACKEND: "file",
    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "false"
  };
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    ...testFiles,
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: fileBackedBehaviorEnv(),
    maxBuffer: 1024 * 1024 * 10
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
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

export async function evaluateObjectAuthorizationContract(baseDir = rootDir, options = {}) {
  const results = [];
  const runBehaviorTests = options.runBehaviorTests ?? runVitestBehaviorTests;
  const behaviorTestRun = runBehaviorTests(objectAuthorizationBehaviorTestFiles);

  results.push({
    details: behaviorTestRun,
    name: "object-authorization-behavior-tests",
    status:
      behaviorTestRun.exitCode === 0 &&
      !behaviorTestRun.signal &&
      !behaviorTestRun.error
        ? "passed"
        : "failed",
    title: "Object authorization contract runs executable cross-tenant behavior tests"
  });

  for (const surface of objectAuthorizationSurfaces) {
    const absolutePath = path.join(baseDir, surface.file);
    const contents = await readText(absolutePath);

    results.push({
      details: { path: absolutePath },
      name: `${surface.file}:exists`,
      status: contents ? "passed" : "failed",
      title: `${surface.title} file exists`
    });

    if (!contents) {
      continue;
    }

    for (const check of surface.checks) {
      const missing = missingTokens(contents, check.tokens);

      results.push({
        details: {
          file: surface.file,
          missing,
          requiredTokens: check.tokens
        },
        name: check.name,
        status: missing.length === 0 ? "passed" : "failed",
        title: `${surface.title}: ${check.name}`
      });
    }
  }

  const failed = results.filter((result) => result.status !== "passed");

  return {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      surfaces: objectAuthorizationSurfaces.length,
      total: results.length
    }
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = await evaluateObjectAuthorizationContract(rootDir);
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        checks: report.results.map((result) => ({
          name: result.name,
          status: result.status
        })),
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
