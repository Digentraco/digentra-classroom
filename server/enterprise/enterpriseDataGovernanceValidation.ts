import { z } from "zod";
import type {
  CreateDataExportRequestInput,
  CreateDataSubjectRequestInput,
  HardenEnterpriseDataGovernanceInput,
  RunDataRetentionInput,
  UpdateDataSubjectRequestInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const dataGovernanceObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const dataGovernanceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Data governance identifiers must be stable safe identifiers.");

const controlCharacterFreeTextSchema = z
  .string()
  .trim()
  .regex(/^[^\u0000-\u001F\u007F]+$/, "Data governance text cannot contain control characters.");

const createDataExportRequestBoundarySchema = dataGovernanceObject({
  scope: z.enum(["tenant", "resources", "students", "audit"]),
  format: z.enum(["json", "csv"]),
  studentId: dataGovernanceIdSchema.optional(),
  organizationUnitId: dataGovernanceIdSchema.optional()
}).superRefine((request, context) => {
  if (request.studentId && request.scope !== "students") {
    context.addIssue({
      code: "custom",
      path: ["studentId"],
      message: "studentId can only be used with the students export scope."
    });
  }

  if (request.organizationUnitId && request.scope !== "students") {
    context.addIssue({
      code: "custom",
      path: ["organizationUnitId"],
      message: "organizationUnitId can only be used with the students export scope."
    });
  }

  if (request.studentId && request.organizationUnitId) {
    context.addIssue({
      code: "custom",
      path: ["organizationUnitId"],
      message: "Data exports can target either a student or an organization unit, not both."
    });
  }
});

const runDataRetentionBoundarySchema = dataGovernanceObject({
  mode: z.enum(["dry_run", "apply"])
});

const createDataSubjectRequestBoundarySchema = dataGovernanceObject({
  studentId: dataGovernanceIdSchema,
  requesterName: controlCharacterFreeTextSchema.min(1).max(120),
  requestType: z.enum(["access", "export", "correction", "deletion"]),
  reason: controlCharacterFreeTextSchema.max(500).optional()
});

const updateDataSubjectRequestBoundarySchema = dataGovernanceObject({
  id: dataGovernanceIdSchema,
  status: z.enum(["open", "in_review", "fulfilled", "rejected"])
});

const hardenEnterpriseDataGovernanceBoundarySchema = dataGovernanceObject({
  subjectRequestStatus: z.enum(["fulfilled", "rejected"]).optional()
});

function parseDataGovernanceInput<Output>(
  schema: z.ZodType<Output>,
  value: unknown,
  errorPrefix: string
): Output {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new EnterpriseRepositoryError(
      400,
      `${errorPrefix}: ${result.error.issues.map((issue) => issue.message).join("; ")}`
    );
  }

  return result.data;
}

export function validateCreateDataExportRequestInput(
  value: unknown
): CreateDataExportRequestInput {
  return parseDataGovernanceInput(
    createDataExportRequestBoundarySchema,
    value,
    "Enterprise data export request input is invalid"
  );
}

export function validateRunDataRetentionInput(value: unknown): RunDataRetentionInput {
  return parseDataGovernanceInput(
    runDataRetentionBoundarySchema,
    value,
    "Enterprise data retention request input is invalid"
  );
}

export function validateCreateDataSubjectRequestInput(
  value: unknown
): CreateDataSubjectRequestInput {
  return parseDataGovernanceInput(
    createDataSubjectRequestBoundarySchema,
    value,
    "Enterprise data subject request creation input is invalid"
  );
}

export function validateUpdateDataSubjectRequestInput(
  value: unknown
): UpdateDataSubjectRequestInput {
  return parseDataGovernanceInput(
    updateDataSubjectRequestBoundarySchema,
    value,
    "Enterprise data subject request status input is invalid"
  );
}

export function validateHardenEnterpriseDataGovernanceInput(
  value: unknown
): HardenEnterpriseDataGovernanceInput {
  return parseDataGovernanceInput(
    hardenEnterpriseDataGovernanceBoundarySchema,
    value,
    "Enterprise data governance readiness input is invalid"
  );
}
