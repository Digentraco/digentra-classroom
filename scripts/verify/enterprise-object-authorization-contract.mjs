import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-object-authorization-report.json");

export const objectAuthorizationSurfaces = [
  {
    file: "server/enterprise/enterpriseAssignmentDelivery.ts",
    title: "Assignment delivery mutations re-authorize the target assignment",
    checks: [
      {
        name: "assignment-baseline-scope",
        tokens: [
          "runAssignmentDeliveryUpdateWorkflow",
          "const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot",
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
          "assertApprovalStatusTransitionAllowed(existingApproval, input.status)"
        ]
      },
      {
        name: "approval-live-state-reauthorization",
        tokens: [
          "const liveApproval = liveSnapshot.approvals.find",
          "input.dependencies.assertTenantScoped(input.actor, liveApproval.tenantId)",
          "assertApprovalStatusTransitionAllowed(liveApproval, input.status)"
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
          "input.assertTenantScoped(input.actor, student.tenantId)",
          "input.assertTenantScoped(input.actor, unit.tenantId)"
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
          "const student = findStudentOrThrow(baselineSnapshot, input.request.studentId)",
          "input.dependencies.assertTenantScoped(input.actor, student.tenantId)",
          "const liveStudent = findStudentOrThrow(liveSnapshot, input.request.studentId)",
          "input.dependencies.assertTenantScoped(input.actor, liveStudent.tenantId)"
        ]
      },
      {
        name: "dsr-update-request-baseline-and-live-check",
        tokens: [
          "runDataSubjectRequestStatusUpdateWorkflow",
          "const request = findDataSubjectRequestOrThrow(baselineSnapshot, input.request.id)",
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
          "const liveExistingJob = input.request.id",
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
          "input.dependencies.assertTenantScoped(input.actor, currentTeacher.tenantId)",
          "const liveTeacher = liveSnapshot.teachers.find",
          "input.dependencies.assertTenantScoped(input.actor, liveTeacher.tenantId)"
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
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id)",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id)"
        ]
      },
      {
        name: "access-review-complete-review-baseline-and-live-check",
        tokens: [
          "runAccessReviewCompletionWorkflow",
          "const review = baselineSnapshot.accessReviews.find",
          "input.dependencies.assertTenantScoped(input.actor, review.tenantId)",
          "const liveReview = liveSnapshot.accessReviews.find",
          "input.dependencies.assertTenantScoped(input.actor, liveReview.tenantId)"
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
          "const existingRule = baselineSnapshot.compliancePolicies.find",
          "input.dependencies.assertTenantScoped(input.actor, existingRule.tenantId)",
          "const liveRule = liveSnapshot.compliancePolicies.find",
          "input.dependencies.assertTenantScoped(input.actor, liveRule.tenantId)"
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
          "runOrganizationUnitUpdateWorkflow",
          "const existingUnit = findOrganizationUnitOrThrow(baselineSnapshot, input.request.id)",
          "input.dependencies.assertTenantScoped(input.actor, existingUnit.tenantId)",
          "const liveUnit = findOrganizationUnitOrThrow(liveSnapshot, input.request.id)",
          "input.dependencies.assertTenantScoped(input.actor, liveUnit.tenantId)"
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

export async function evaluateObjectAuthorizationContract(baseDir = rootDir) {
  const results = [];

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
