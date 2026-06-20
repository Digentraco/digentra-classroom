import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CurriculumStandard,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function standard(overrides: Partial<CurriculumStandard> = {}): CurriculumStandard {
  return {
    code: "SCI-4-OLD",
    description: "Old standard",
    gradeBand: "Grade 4",
    id: "std_target",
    strand: "Earth Science",
    subject: "science",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function curriculumSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    curriculumStandards: [standard({ tenantId: snapshot.tenant.id })]
  };
}

describe("enterprise repository curriculum standard PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production curriculum standard create and update through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = curriculumSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production curriculum standard mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production curriculum standard mutation must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production curriculum standard mutation must not use operational mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const { createCurriculumStandard, updateCurriculumStandard } =
      await import("./enterpriseRepository");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["curriculum_lead"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const createdSnapshot = await createCurriculumStandard(
      {
        code: " sci-4-1 ",
        description: " Students explain the water cycle. ",
        gradeBand: " Grade 4 ",
        strand: " Earth Science ",
        subject: "science"
      },
      actor,
      baseSnapshot
    );
    const updatedSnapshot = await updateCurriculumStandard(
      {
        code: "SCI-4-UPDATED",
        description: "Students explain the water cycle.",
        gradeBand: "Grade 4",
        id: "std_target",
        strand: "Earth Science",
        subject: "science"
      },
      actor,
      baseSnapshot
    );

    expect(createdSnapshot.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-1",
      subject: "science"
    });
    expect(updatedSnapshot.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-UPDATED",
      id: "std_target"
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        curriculumStandards: [
          expect.objectContaining({
            code: "SCI-4-1"
          }),
          expect.objectContaining({
            id: "std_target"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "curriculum.standard.created",
          entityType: "curriculum_standard"
        })
      ]
    );
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        curriculumStandards: [
          expect.objectContaining({
            code: "SCI-4-UPDATED",
            id: "std_target"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "curriculum.standard.updated",
          entityId: "std_target"
        })
      ]
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
