import { z } from "zod";
import type { CreateEnterpriseReportExportInput } from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const reportObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const enterpriseReportTypeSchema = z.enum([
  "usage_summary",
  "audit_activity",
  "capacity_planning",
  "launch_operations",
  "access_review_evidence",
  "launch_evidence",
  "renewal_evidence",
  "trust_evidence",
  "procurement_readiness",
  "enterprise_evidence_bundle"
]);

const enterpriseReportFormatSchema = z.enum(["json", "csv"]);
const reportDatetimeSchema = z.string().trim().datetime();

const createEnterpriseReportExportBoundarySchema = reportObject({
    reportType: enterpriseReportTypeSchema,
    format: enterpriseReportFormatSchema,
    periodStart: reportDatetimeSchema.optional(),
    periodEnd: reportDatetimeSchema.optional()
  })
  .superRefine((input, context) => {
    if (!input.periodStart && !input.periodEnd) {
      return;
    }

    if (!input.periodStart || !input.periodEnd) {
      context.addIssue({
        code: "custom",
        message: "Enterprise report periodStart and periodEnd must be provided together.",
        path: input.periodStart ? ["periodEnd"] : ["periodStart"]
      });
      return;
    }

    if (new Date(input.periodStart).getTime() > new Date(input.periodEnd).getTime()) {
      context.addIssue({
        code: "custom",
        message: "Enterprise report periodStart must be before periodEnd.",
        path: ["periodStart"]
      });
    }
  });

function parseReportInput<Output>(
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

export function validateCreateEnterpriseReportExportInput(
  value: unknown
): CreateEnterpriseReportExportInput {
  return parseReportInput(
    createEnterpriseReportExportBoundarySchema,
    value,
    "Enterprise report export input is invalid"
  );
}
