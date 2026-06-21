import { describe, expect, it } from "vitest";
import {
  localIncidentDueAt,
  localIncidentResolutionHours,
  localTemplateVersionId,
  normalizeLocalAssignmentRubric,
  normalizeLocalLaunchOperationsPolicy,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { Assignment, AssignmentRubric, EnterpriseSnapshot, StudentSubmission } from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local snapshot defaults", () => {
  it("normalizes launch policy, assignments, submissions, and template version ids", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const assignment = {
      ...snapshot.assignments[0],
      status: "draft",
      deliveryStatus: undefined,
      deliveryReadiness: undefined,
      studentVisible: undefined,
      standardIds: undefined
    } as unknown as Assignment;
    const submission = {
      ...snapshot.studentSubmissions[0],
      assignmentId: assignment.id,
      studentId: snapshot.students[0].id,
      studentName: "",
      classroomId: "",
      status: undefined,
      responseText: undefined,
      submittedAt: "",
      score: 9,
      maxScore: 10,
      masteryBand: undefined
    } as unknown as StudentSubmission;

    const normalized = withEnterpriseSnapshotDefaults({
      ...snapshot,
      launchOperationsPolicy: {
        ...snapshot.launchOperationsPolicy,
        dueSoonHours: 0,
        escalateOverdueHours: 9999
      },
      assignments: [assignment],
      studentSubmissions: [submission]
    });

    expect(normalized.launchOperationsPolicy.dueSoonHours).toBe(1);
    expect(normalized.launchOperationsPolicy.escalateOverdueHours).toBe(720);
    expect(normalized.assignments[0]).toEqual(
      expect.objectContaining({
        deliveryStatus: "not_ready",
        studentVisible: false,
        deliveryReadiness: expect.objectContaining({
          status: "not_ready",
          dueDateReady: true
        })
      })
    );
    expect(normalized.studentSubmissions[0]).toEqual(
      expect.objectContaining({
        assignmentId: assignment.id,
        studentId: snapshot.students[0].id,
        studentName: snapshot.students[0].name,
        masteryBand: "advanced"
      })
    );
    expect(localTemplateVersionId("template_science", 4)).toBe("template_science_v4");
  });

  it("keeps shared helper behavior deterministic for incident SLAs and rubrics", () => {
    const rubric: AssignmentRubric = {
      id: "rubric_test",
      assignmentId: "",
      title: "  ",
      criteria: [
        {
          id: "",
          label: "  Evidence  ",
          description: "  Uses evidence clearly.  ",
          maxScore: 0,
          standardIds: ["std_ela"]
        }
      ],
      standardIds: ["std_science"],
      createdAt: ""
    };

    const normalizedRubric = normalizeLocalAssignmentRubric(
      rubric,
      "assignment_001",
      "tenant_northview",
      ["std_math"]
    );

    expect(normalizedRubric).toEqual(
      expect.objectContaining({
        tenantId: "tenant_northview",
        assignmentId: "assignment_001",
        title: "Assignment Rubric",
        standardIds: ["std_science", "std_math", "std_ela"]
      })
    );
    expect(normalizedRubric?.criteria[0]).toEqual(
      expect.objectContaining({
        id: "crit_1",
        label: "Evidence",
        description: "Uses evidence clearly.",
        maxScore: 1
      })
    );
    expect(normalizeLocalLaunchOperationsPolicy({ dueSoonHours: 200 }).dueSoonHours).toBe(168);
    expect(localIncidentResolutionHours("sev1")).toBe(4);
    expect(localIncidentDueAt("2026-06-14T00:00:00.000Z", "sev2")).toBe(
      "2026-06-15T00:00:00.000Z"
    );
  });

  it("strips IdP webhook secret material before snapshots enter client state", () => {
    const snapshot = cloneEnterpriseSnapshot();
    snapshot.idpDirectorySyncJobs = [
      {
        id: "idp_job_secret",
        tenantId: snapshot.tenant.id,
        providerName: "Okta",
        adapter: "okta_scim",
        enabled: true,
        frequency: "daily",
        mode: "apply",
        status: "scheduled",
        deprovisionMissingUsers: true,
        webhookEnabled: true,
        webhookSecretConfigured: true,
        webhookSecret: "raw-local-webhook-secret",
        webhookSecretHash: "sha256:raw-local-webhook-secret",
        webhookSecretPreview: "raw-...cret",
        sampleUsers: [],
        updatedAt: "2026-06-18T00:00:00.000Z"
      }
    ];

    const normalized = withEnterpriseSnapshotDefaults(snapshot);
    const job = normalized.idpDirectorySyncJobs[0];
    const serialized = JSON.stringify(normalized.idpDirectorySyncJobs);

    expect(job).toMatchObject({
      id: "idp_job_secret",
      webhookEnabled: true,
      webhookSecretConfigured: true
    });
    expect(job).not.toHaveProperty("webhookSecret");
    expect(job).not.toHaveProperty("webhookSecretHash");
    expect(job).not.toHaveProperty("webhookSecretPreview");
    expect(serialized).not.toContain("raw-local-webhook-secret");
    expect(serialized).not.toContain("raw-...cret");
  });
});
