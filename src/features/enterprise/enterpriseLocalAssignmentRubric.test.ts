import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAssignmentRubricUpsert } from "./enterpriseLocalAssignmentRubric";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T18:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local assignment rubric upsert", () => {
  it("updates assignment rubrics with normalized criteria, standards, and audit evidence", () => {
    const baseSnapshot = snapshot();
    const existingRubric = baseSnapshot.assignments.find((assignment) => assignment.id === "assign_001")?.rubric;

    const result = runLocalAssignmentRubricUpsert({
      input: {
        assignmentId: "assign_001",
        title: "  Updated Water Cycle Rubric  ",
        standardIds: ["std_sci_4_earth_01", "std_sci_4_earth_01"],
        criteria: [
          {
            id: "  crit_updated_cycle  ",
            label: "  Cycle explanation  ",
            description: "  Explains the full water cycle.  ",
            maxScore: 3.6,
            standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_sci_4_vocab_02"]
          },
          {
            id: "crit_vocab_precision",
            label: "Vocabulary precision",
            description: "Uses science terms accurately.",
            maxScore: 0.2,
            standardIds: ["std_sci_4_vocab_02"]
          }
        ]
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(result.rubric).toMatchObject({
      id: "rubric_assign_001",
      tenantId: enterpriseSnapshot.tenant.id,
      assignmentId: "assign_001",
      title: "Updated Water Cycle Rubric",
      standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02"],
      createdAt: existingRubric?.createdAt,
      updatedAt: now
    });
    expect(result.rubric.criteria).toEqual([
      {
        id: "crit_updated_cycle",
        label: "Cycle explanation",
        description: "Explains the full water cycle.",
        maxScore: 4,
        standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02"]
      },
      {
        id: "crit_vocab_precision",
        label: "Vocabulary precision",
        description: "Uses science terms accurately.",
        maxScore: 1,
        standardIds: ["std_sci_4_vocab_02"]
      }
    ]);
    expect(assignment?.rubric).toEqual(result.rubric);
    expect(assignment?.standardIds).toEqual(["std_sci_4_earth_01", "std_sci_4_vocab_02"]);
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.rubric.updated",
      entityType: "assignment",
      entityId: "assign_001",
      metadata: {
        rubricId: "rubric_assign_001",
        criteria: 2,
        standards: 2
      }
    });
  });

  it("creates rubric ids for assignments without an existing rubric", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.assignments = [
      {
        ...baseSnapshot.assignments[0],
        id: "assign_without_rubric",
        rubric: undefined,
        standardIds: []
      }
    ];

    const result = runLocalAssignmentRubricUpsert({
      input: {
        assignmentId: "assign_without_rubric",
        title: "New Rubric",
        standardIds: ["std_sci_4_earth_01"],
        criteria: [
          {
            label: "Understanding",
            description: "Shows understanding.",
            maxScore: 4,
            standardIds: ["std_sci_4_earth_01"]
          }
        ]
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      rubricId: "rubric_new_assignment",
      createAuditLogEntry: auditEntry
    });

    expect(result.rubric).toMatchObject({
      id: "rubric_new_assignment",
      createdAt: now,
      updatedAt: now
    });
    expect(result.rubric.criteria[0].id).toMatch(/^local_crit_/);
  });

  it("rejects missing assignments and unknown standards", () => {
    expect(() =>
      runLocalAssignmentRubricUpsert({
        input: {
          assignmentId: "missing_assignment",
          title: "Rubric",
          standardIds: [],
          criteria: []
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    expect(() =>
      runLocalAssignmentRubricUpsert({
        input: {
          assignmentId: "assign_001",
          title: "Rubric",
          standardIds: ["unknown_standard"],
          criteria: []
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Unknown curriculum standard id(s): unknown_standard");
  });
});
