import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  EnterpriseRiskRegister,
  LaunchEvidencePacket,
  OrganizationUnit,
  SsoClaimMapping
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTenantLaunchActivation,
  computeLaunchReadiness,
  evaluateTenantLaunchReadinessGate,
  evaluateTenantLaunchRiskGate,
  launchReadinessBlockedCheckTitles,
  launchReadinessWarningCheckTitles,
  runTenantLaunchActivationWorkflow,
  runTenantLaunchSignOffWorkflow,
  tenantLaunchActivatedAuditMetadata,
  tenantLaunchBlockedAuditMetadata,
  tenantLaunchCriticalRiskBlockedAuditMetadata,
  tenantLaunchSignOffAuditMetadata,
  tenantLaunchWarningAcknowledgementAuditMetadata
} from "./enterpriseLaunchReadiness";

const now = new Date("2026-06-14T12:00:00.000Z");

function normalizeSsoClaimMappings(
  mappings: SsoClaimMapping[] | undefined,
  tenantId: string,
  organizationUnits: OrganizationUnit[]
): SsoClaimMapping[] {
  return (mappings ?? []).map((mapping) => {
    const unit = mapping.organizationUnitId
      ? organizationUnits.find((item) => item.id === mapping.organizationUnitId)
      : undefined;

    return {
      ...mapping,
      tenantId: mapping.tenantId ?? tenantId,
      status: mapping.status ?? "enabled",
      organizationUnitName: unit?.name ?? mapping.organizationUnitName
    };
  });
}

function readySnapshot(overrides: Record<string, unknown> = {}): EnterpriseSnapshot {
  return {
    aiSafetyEvaluations: [],
    approvals: [],
    branding: {
      displayName: "Northview District"
    },
    classrooms: [{ id: "classroom_1", name: "Grade 4 Science" }],
    compliancePolicies: [{ id: "policy_1", status: "enabled" }],
    customerSuccessPlan: {
      lifecycleStage: "implementation",
      updatedAt: now.toISOString()
    },
    dataSubjectRequests: [],
    exportPolicy: {
      defaultPaperSize: "letter",
      defaultPdfTheme: "clean"
    },
    implementationChecklist: [
      {
        id: "step_required",
        required: true,
        status: "completed",
        title: "Complete launch checklist"
      }
    ],
    integrations: [{ id: "lms_1", name: "Google Classroom", status: "connected" }],
    organizationUnits: [
      {
        id: "school_1",
        name: "Northview Elementary",
        status: "active",
        type: "school"
      }
    ],
    planLimitEvents: [],
    planUsage: {
      studentLimit: 300,
      studentsUsed: 120,
      teacherSeatLimit: 20,
      teacherSeatsUsed: 10
    },
    policyViolations: [],
    reviewTasks: [],
    securityPolicy: {
      allowedEmailDomains: ["northview.example"],
      dataRetentionDays: 365
    },
    sso: {
      enforcedForStaff: true,
      provider: "Google Workspace",
      status: "connected"
    },
    ssoClaimMappings: [
      {
        assignedRoles: ["teacher"],
        createdAt: now.toISOString(),
        id: "mapping_1",
        matchType: "email_domain",
        matchValue: "northview.example",
        status: "enabled",
        tenantId: "tenant_unit",
        updatedAt: now.toISOString(),
        updatedByName: "System"
      }
    ],
    students: [{ id: "student_1", status: "active" }],
    teachers: [{ id: "teacher_1", status: "active" }],
    tenant: {
      billingStatus: "active",
      id: "tenant_unit"
    },
    ...overrides
  } as unknown as EnterpriseSnapshot;
}

function launchEvidencePacket(
  snapshot: EnterpriseSnapshot,
  overrides: Partial<LaunchEvidencePacket> = {}
): LaunchEvidencePacket {
  const launchReadiness =
    snapshot.launchReadiness ?? computeLaunchReadiness(snapshot, { normalizeSsoClaimMappings });
  const lifecycleStage = snapshot.customerSuccessPlan?.lifecycleStage ?? "implementation";

  return {
    tenantId: snapshot.tenant.id,
    tenantName: "Northview District",
    generatedAt: now.toISOString(),
    launchStatus: "ready_for_signoff",
    activationStatus: "active",
    launchReadiness,
    implementationSummary: {} as LaunchEvidencePacket["implementationSummary"],
    ownerSignOff: {
      status: "ready",
      required: true,
      warningsAcknowledged: false,
      criticalRisksAcknowledged: false
    },
    approvalGate: {
      status: "clear",
      requiredApproverRoles: ["owner"],
      criticalRisks: 0,
      launchBlockers: 0,
      remediationActions: 0,
      warnings: 0,
      requirements: [],
      recommendedActions: []
    },
    customerSuccessHandoff: {
      ownerName: "Customer Success",
      lifecycleStage,
      openMilestones: 0,
      blockedMilestones: 0,
      recommendedActions: []
    },
    evidenceItems: [],
    auditTrail: [],
    aiSafetySummary: {
      total: 0,
      needsReview: 0,
      blocked: 0,
      highRisk: 0
    },
    reviewQueueSummary: {
      open: 0,
      overdue: 0,
      urgent: 0
    },
    policyRemediationEvidence: {} as LaunchEvidencePacket["policyRemediationEvidence"],
    auditIntegrity: {
      totalEntries: 0
    } as LaunchEvidencePacket["auditIntegrity"],
    exportSummary: {
      reportExports: 0
    },
    recommendedActions: [],
    ...overrides
  };
}

describe("enterprise launch readiness", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes launch readiness when every launch gate is clear", () => {
    const report = computeLaunchReadiness(readySnapshot(), { normalizeSsoClaimMappings });

    expect(report).toMatchObject({
      blockers: 0,
      completedRequiredSteps: 1,
      generatedAt: now.toISOString(),
      ready: true,
      requiredSteps: 1,
      warnings: 0
    });
    expect(report.checks.map((check) => check.id)).toEqual([
      "required_checklist",
      "blocked_steps",
      "identity_security",
      "organization_structure",
      "roster_ready",
      "billing_capacity",
      "data_governance",
      "compliance_guardrails",
      "ai_safety_governance",
      "review_queue_sla",
      "branding_export_policy",
      "lms_handoff"
    ]);
    expect(report.checks.every((check) => check.status === "passed")).toBe(true);
    expect(applyTenantLaunchActivation(readySnapshot()).tenant.status).toBe("active");
    expect(
      tenantLaunchActivatedAuditMetadata({
        acknowledgeWarnings: true,
        criticalRisks: 0,
        readiness: report,
        remediationActions: 0,
        warningChecks: []
      })
    ).toMatchObject({
      completedRequiredSteps: 1,
      criticalRisks: 0,
      warningsAcknowledged: true
    });
  });

  it("evaluates launch readiness, warning acknowledgement, and risk gates", () => {
    const warningReport = computeLaunchReadiness(readySnapshot({ integrations: [] }), {
      normalizeSsoClaimMappings
    });
    const warningGate = evaluateTenantLaunchReadinessGate({
      readiness: warningReport
    });
    const acknowledgedGate = evaluateTenantLaunchReadinessGate({
      acknowledgeWarnings: true,
      readiness: warningReport
    });
    const riskBlockedGate = evaluateTenantLaunchRiskGate({
      criticalRisks: 1,
      readiness: warningReport,
      remediationActions: 0
    });
    const riskPassedGate = evaluateTenantLaunchRiskGate({
      criticalRisks: 1,
      readiness: warningReport,
      remediationActions: 2
    });

    expect(warningReport).toMatchObject({
      blockers: 0,
      ready: true,
      warnings: 1
    });
    expect(warningGate).toMatchObject({
      auditAction: "tenant.launch.warning_acknowledgement_required",
      status: "warning_acknowledgement_required",
      warningChecks: ["LMS handoff"]
    });
    expect(acknowledgedGate).toEqual({
      status: "passed",
      warningChecks: ["LMS handoff"]
    });
    expect(riskBlockedGate).toMatchObject({
      auditAction: "tenant.launch.blocked",
      message: "Tenant launch is blocked: create a critical risk remediation plan before activation.",
      status: "blocked"
    });
    expect(riskPassedGate).toEqual({
      remediationActions: 2,
      status: "passed"
    });
  });

  it("runs tenant launch activation through injected enterprise dependencies", async () => {
    const baseSnapshot = readySnapshot();
    const readiness = computeLaunchReadiness(baseSnapshot, { normalizeSsoClaimMappings });
    const actor = {
      id: "owner_unit",
      name: "Launch Owner",
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        launchReadiness: readiness,
        tenant: {
          ...baseSnapshot.tenant,
          status: "implementation"
        }
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const riskRegister: EnterpriseRiskRegister = {
      critical: 0,
      generatedAt: now.toISOString(),
      info: 0,
      items: [],
      open: 0,
      resolved: 0,
      tenantId: "tenant_unit",
      topRisks: [],
      total: 0,
      warning: 0,
      watch: 0
    };

    const snapshot = await runTenantLaunchActivationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseRiskRegister: () => riskRegister,
        buildRiskRemediationPlanFromAudit: () => undefined,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: [],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_activation",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        acknowledgeWarnings: true
      }
    });

    expect(snapshot.tenant.status).toBe("active");
    expect(state.auditLog[0]).toMatchObject({
      action: "tenant.launch.activated",
      entityId: "tenant_unit",
      entityType: "enterprise",
      metadata: {
        completedRequiredSteps: 1,
        criticalRisks: 0,
        remediationActions: 0,
        requiredSteps: 1,
        warnings: 0,
        warningsAcknowledged: true
      }
    });
  });

  it("runs tenant launch sign-off with launch evidence and audit metadata", async () => {
    const baseSnapshot = readySnapshot({
      launchReadiness: computeLaunchReadiness(readySnapshot(), { normalizeSsoClaimMappings })
    });
    const actor = {
      id: "owner_unit",
      name: "Launch Owner",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: baseSnapshot,
      updatedAt: now.toISOString()
    };
    const buildEnterpriseLaunchEvidencePacket = vi.fn(
      (snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
      launchEvidencePacket(snapshot, {
        auditTrail: auditLog,
        ownerSignOff: auditLog.some((entry) => entry.action === "tenant.launch.signed_off")
          ? {
              status: "signed_off",
              required: true,
              signedOffAt: now.toISOString(),
              signedOffById: actor.id,
              signedOffByName: actor.name,
              note: "Ready for launch",
              warningsAcknowledged: true,
              criticalRisksAcknowledged: true
            }
          : {
              status: "ready",
              required: true,
              warningsAcknowledged: false,
              criticalRisksAcknowledged: false
            }
      })
    );

    const result = await runTenantLaunchSignOffWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe("tenant_unit");
        },
        buildEnterpriseLaunchEvidencePacket,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_signoff",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        now: () => now.toISOString(),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        note: "  Ready for launch  "
      }
    });

    expect(result.ownerSignOff.status).toBe("signed_off");
    expect(state.snapshot.customerSuccessPlan).toMatchObject({
      lifecycleStage: "adoption",
      updatedAt: now.toISOString()
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "tenant.launch.signed_off",
      entityId: "tenant_unit",
      metadata: {
        approvalGateStatus: "clear",
        lifecycleStage: "adoption",
        note: "Ready for launch",
        warningsAcknowledged: true
      }
    });
    expect(
      tenantLaunchSignOffAuditMetadata({
        input: {
          acknowledgeCriticalRisks: true,
          acknowledgeWarnings: true,
          note: "  Ready for launch  "
        },
        lifecycleStage: "adoption",
        packet: launchEvidencePacket(baseSnapshot)
      })
    ).toMatchObject({
      lifecycleStage: "adoption",
      note: "Ready for launch",
      warningsAcknowledged: true
    });
  });

  it("requires warning acknowledgement before tenant launch sign-off", async () => {
    const baseSnapshot = readySnapshot({
      launchReadiness: computeLaunchReadiness(readySnapshot(), { normalizeSsoClaimMappings })
    });
    const actor = {
      id: "owner_unit",
      name: "Launch Owner",
      tenantId: "tenant_unit"
    };
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: baseSnapshot,
      updatedAt: now.toISOString()
    };

    await expect(
      runTenantLaunchSignOffWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          buildEnterpriseLaunchEvidencePacket: (snapshot, auditLog) =>
            launchEvidencePacket(snapshot, {
              auditTrail: auditLog,
              approvalGate: {
                ...launchEvidencePacket(snapshot).approvalGate,
                warnings: 1
              }
            }),
          createAuditLogEntry: (
            auditActor,
            action,
            entityType,
            entityId,
            metadata
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: [],
            createdAt: now.toISOString(),
            entityId,
            entityType,
            id: "audit_launch_signoff",
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => state,
          updateState: async (mutator) => mutator(state)
        },
        request: {
          acknowledgeWarnings: false
        }
      })
    ).rejects.toThrow("Acknowledge launch warnings before sign-off.");
  });

  it("rechecks live launch approval gate before writing sign-off", async () => {
    const baseSnapshot = readySnapshot({
      launchReadiness: computeLaunchReadiness(readySnapshot(), { normalizeSsoClaimMappings })
    });
    const actor = {
      id: "owner_unit",
      name: "Launch Owner",
      tenantId: "tenant_unit"
    };
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: baseSnapshot,
      updatedAt: now.toISOString()
    };
    const liveState: EnterpriseStateFile = {
      ...staleState,
      snapshot: {
        ...baseSnapshot,
        launchReadiness: {
          ...baseSnapshot.launchReadiness,
          blockers: 1
        }
      } as EnterpriseSnapshot
    };

    await expect(
      runTenantLaunchSignOffWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          buildEnterpriseLaunchEvidencePacket: (snapshot, auditLog) =>
            launchEvidencePacket(snapshot, {
              auditTrail: auditLog,
              approvalGate:
                snapshot.launchReadiness.blockers > 0
                  ? {
                      ...launchEvidencePacket(snapshot).approvalGate,
                      status: "blocked",
                      recommendedActions: ["Resolve launch blockers."]
                    }
                  : launchEvidencePacket(snapshot).approvalGate
            }),
          createAuditLogEntry: (
            auditActor,
            action,
            entityType,
            entityId,
            metadata
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: [],
            createdAt: now.toISOString(),
            entityId,
            entityType,
            id: "audit_launch_signoff",
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => staleState,
          updateState: async (mutator) => mutator(liveState)
        },
        request: {
          acknowledgeCriticalRisks: true,
          acknowledgeWarnings: true
        }
      })
    ).rejects.toThrow("Launch approval gate is blocked: Resolve launch blockers.");
  });

  it("blocks launch on required enterprise gates while keeping LMS handoff as non-blocking warning", () => {
    const report = computeLaunchReadiness(
      readySnapshot({
        aiSafetyEvaluations: [
          {
            checkedAt: now.toISOString(),
            flags: [],
            gradeLevel: "Grade 4",
            id: "ai_blocked",
            inputFingerprint: "blocked",
            modelProvider: "openai",
            promptPolicyVersion: "policy",
            resourceId: "resource_1",
            resourceTitle: "Unsafe resource",
            resourceType: "worksheet",
            riskLevel: "high",
            sourceTopic: "Unsafe topic",
            status: "blocked",
            subject: "science",
            teacherReviewRequired: true,
            tenantId: "tenant_unit"
          }
        ],
        branding: { displayName: "" },
        classrooms: [],
        compliancePolicies: [],
        implementationChecklist: [
          {
            id: "step_blocked",
            required: true,
            status: "blocked",
            title: "Configure SSO"
          }
        ],
        integrations: [],
        organizationUnits: [],
        planLimitEvents: [{ id: "capacity", status: "blocked" }],
        planUsage: {
          studentLimit: 100,
          studentsUsed: 101,
          teacherSeatLimit: 10,
          teacherSeatsUsed: 11
        },
        policyViolations: [
          {
            action: "Block publish",
            id: "policy_critical",
            reasons: ["Critical policy violation"],
            severity: "critical",
            status: "open"
          }
        ],
        reviewTasks: [
          {
            approvalId: "approval_1",
            approvalRequestType: "resource",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-10T00:00:00.000Z",
            dueAt: "2026-06-12T00:00:00.000Z",
            id: "review_overdue",
            priority: "urgent",
            slaHours: 48,
            status: "open",
            taskType: "resource_approval",
            title: "Review unsafe resource"
          }
        ],
        securityPolicy: {
          allowedEmailDomains: [],
          dataRetentionDays: 0
        },
        sso: {
          enforcedForStaff: false,
          provider: "Google Workspace",
          status: "not_connected"
        },
        ssoClaimMappings: [],
        students: [{ id: "student_1", status: "suspended" }],
        teachers: [{ id: "teacher_1", status: "invited" }],
        tenant: {
          billingStatus: "past_due",
          id: "tenant_unit"
        }
      }),
      { normalizeSsoClaimMappings }
    );
    const byId = Object.fromEntries(report.checks.map((check) => [check.id, check]));

    expect(report.ready).toBe(false);
    expect(report.blockers).toBeGreaterThanOrEqual(10);
    expect(report.warnings).toBe(1);
    expect(byId.required_checklist.status).toBe("blocked");
    expect(byId.identity_security.status).toBe("blocked");
    expect(byId.ai_safety_governance.status).toBe("blocked");
    expect(byId.review_queue_sla.status).toBe("blocked");
    expect(byId.lms_handoff).toMatchObject({
      blocking: false,
      status: "warning"
    });
    expect(launchReadinessBlockedCheckTitles(report)).toContain("Required rollout checklist");
    expect(launchReadinessWarningCheckTitles(report)).toEqual(["LMS handoff"]);
    expect(
      tenantLaunchBlockedAuditMetadata({
        blockedChecks: launchReadinessBlockedCheckTitles(report),
        readiness: report
      })
    ).toMatchObject({
      blockers: report.blockers,
      warnings: report.warnings
    });
    expect(
      tenantLaunchWarningAcknowledgementAuditMetadata({
        readiness: report,
        warningChecks: launchReadinessWarningCheckTitles(report)
      })
    ).toEqual({
      warnings: 1,
      warningChecks: "LMS handoff"
    });
    expect(
      tenantLaunchCriticalRiskBlockedAuditMetadata({
        blockedChecks: "Critical enterprise risks require remediation evidence.",
        criticalRisks: 1,
        readiness: report,
        remediationActions: 0
      })
    ).toMatchObject({
      approvalGateStatus: "blocked",
      criticalRisks: 1
    });
    expect(evaluateTenantLaunchReadinessGate({ readiness: report })).toMatchObject({
      auditAction: "tenant.launch.blocked",
      blockedChecks: expect.arrayContaining(["Required rollout checklist"]),
      status: "blocked"
    });
  });
});
