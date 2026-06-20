import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  TemplateAssignmentPipelineResult,
  TemplateVersionMutationResult
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";

const actor: EnterpriseActor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Avery Coleman",
  email: "avery.coleman@northview.edu",
  roles: ["owner", "school_admin", "curriculum_lead"]
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditEntry(action: AuditLogEntry["action"], entityId: string): AuditLogEntry {
  return {
    action,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: actor.roles,
    createdAt: "2026-06-18T00:00:00.000Z",
    entityId,
    entityType: "template",
    id: `audit_${action}_${entityId}`,
    metadata: {},
    tenantId: actor.tenantId
  };
}

afterEach(() => {
  vi.doUnmock("./enterpriseTemplateAssignmentPipeline");
  vi.doUnmock("./enterpriseTemplateVersioning");
  vi.doUnmock("./enterpriseTemplatePublication");
  vi.doUnmock("./enterpriseTemplateUsageMutation");
  vi.doUnmock("./enterpriseTemplateGovernanceMutation");
  vi.doUnmock("./enterprisePostgresLearningWrites");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("enterprise repository templates PostgreSQL authority", () => {
  it("routes production template writes through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseLearningStateToPostgres = vi.fn(async () => undefined);
    const maybeMirrorEnterpriseLearningResultToPostgres = vi.fn(async () => {
      throw new Error("Production template result writes must not use mirror fallback.");
    });
    const maybeMirrorEnterpriseLearningSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production template snapshot writes must not use mirror fallback.");
    });

    const runTemplateAssignmentCreationWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplateAssignmentCreationToPostgres).toBeDefined();
      await input.dependencies.persistTemplateAssignmentCreationToPostgres({
        auditLog: [auditEntry("template.assignment.created", "template_unit")],
        snapshot: baseSnapshot
      });

      return {
        assignment: baseSnapshot.assignments[0],
        blockers: [],
        snapshot: baseSnapshot,
        status: "created",
        template: baseSnapshot.templates[0],
        warnings: []
      } as TemplateAssignmentPipelineResult;
    });
    const runTemplateVersionCreationWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplateVersionMutationToPostgres).toBeDefined();
      await input.dependencies.persistTemplateVersionMutationToPostgres({
        auditLog: [auditEntry("template.version.created", "template_unit")],
        snapshot: baseSnapshot
      });

      return {
        approval: baseSnapshot.approvals[0],
        lineage: {} as TemplateVersionMutationResult["lineage"],
        snapshot: baseSnapshot,
        template: baseSnapshot.templates[0]
      } as TemplateVersionMutationResult;
    });
    const runTemplateVersionRollbackWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplateVersionMutationToPostgres).toBeDefined();
      await input.dependencies.persistTemplateVersionMutationToPostgres({
        auditLog: [auditEntry("template.version.rollback", "template_unit")],
        snapshot: baseSnapshot
      });

      return {
        lineage: {} as TemplateVersionMutationResult["lineage"],
        snapshot: baseSnapshot,
        template: baseSnapshot.templates[0]
      } as TemplateVersionMutationResult;
    });
    const runTemplateApprovalPublicationWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplatePublicationToPostgres).toBeDefined();
      await input.dependencies.persistTemplatePublicationToPostgres({
        auditLog: [auditEntry("template.published", "template_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runTemplateUsageWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplateUsageToPostgres).toBeDefined();
      await input.dependencies.persistTemplateUsageToPostgres({
        auditLog: [auditEntry("template.used", "template_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runTemplateGovernanceUpdateWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistTemplateGovernanceUpdateToPostgres).toBeDefined();
      await input.dependencies.persistTemplateGovernanceUpdateToPostgres({
        auditLog: [auditEntry("template.governance.updated", "template_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });

    vi.doMock("./enterpriseTemplateAssignmentPipeline", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseTemplateAssignmentPipeline")>();

      return {
        ...original,
        runTemplateAssignmentCreationWorkflow
      };
    });
    vi.doMock("./enterpriseTemplateVersioning", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseTemplateVersioning")>();

      return {
        ...original,
        runTemplateVersionCreationWorkflow,
        runTemplateVersionRollbackWorkflow
      };
    });
    vi.doMock("./enterpriseTemplatePublication", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseTemplatePublication")>();

      return {
        ...original,
        runTemplateApprovalPublicationWorkflow
      };
    });
    vi.doMock("./enterpriseTemplateUsageMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseTemplateUsageMutation")>();

      return {
        ...original,
        runTemplateUsageWorkflow
      };
    });
    vi.doMock("./enterpriseTemplateGovernanceMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseTemplateGovernanceMutation")>();

      return {
        ...original,
        runTemplateGovernanceUpdateWorkflow
      };
    });
    vi.doMock("./enterprisePostgresLearningWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresLearningWrites")>();

      return {
        ...original,
        maybeMirrorEnterpriseLearningResultToPostgres,
        maybeMirrorEnterpriseLearningSnapshotToPostgres,
        mirrorEnterpriseLearningStateToPostgres
      };
    });

    const {
      createAssignmentFromTemplate,
      createTemplateVersion,
      publishTemplateFromApproval,
      rollbackTemplateVersion,
      updateTemplateGovernance,
      useTemplateFromLibrary
    } = await import("./enterpriseRepositoryTemplates");

    await expect(
      createAssignmentFromTemplate(
        {
          classroomId: "classroom_unit",
          dueAt: "2026-06-30T00:00:00.000Z",
          templateId: "template_unit"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({ snapshot: baseSnapshot });
    await expect(
      createTemplateVersion(
        {
          changeSummary: "Updated lesson plan",
          id: "template_unit"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({ snapshot: baseSnapshot });
    await expect(
      rollbackTemplateVersion(
        {
          id: "template_unit",
          versionId: "template_unit_v1"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({ snapshot: baseSnapshot });
    await expect(
      publishTemplateFromApproval(
        {
          approvalId: "approval_unit",
          gradeBand: "Grade 4",
          title: "Published Template",
          visibility: "school"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      useTemplateFromLibrary(
        {
          id: "template_unit",
          useContext: "assignment"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      updateTemplateGovernance(
        {
          governanceStatus: "school_safe",
          id: "template_unit"
        } as never,
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runTemplateAssignmentCreationWorkflow).toHaveBeenCalledTimes(1);
    expect(runTemplateVersionCreationWorkflow).toHaveBeenCalledTimes(1);
    expect(runTemplateVersionRollbackWorkflow).toHaveBeenCalledTimes(1);
    expect(runTemplateApprovalPublicationWorkflow).toHaveBeenCalledTimes(1);
    expect(runTemplateUsageWorkflow).toHaveBeenCalledTimes(1);
    expect(runTemplateGovernanceUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledTimes(6);
    expect(maybeMirrorEnterpriseLearningResultToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseLearningSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
