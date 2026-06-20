import { randomUUID } from "crypto";
import { z } from "zod";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  PlanLimitEvent,
  PlanLimitMetric,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import {
  organizationPlanCapacityViolation,
  organizationUsageFor,
  staffSeatCapacityViolation,
  studentCapacityViolation,
  tenantPlanCapacityViolation
} from "./enterpriseCapacityLimits";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { computePlanUsage } from "./enterprisePlanUsage";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface PlanLimitActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface EnterprisePlanLimitWorkflowDependencies<Actor extends PlanLimitActor> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

interface PlanLimitEventRequest {
  metric: PlanLimitMetric;
  status: PlanLimitEvent["status"];
  message: string;
  currentValue: number;
  limitValue: number;
  organizationUnitId?: string;
}

const planLimitIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Plan limit identifiers must be stable safe identifiers.");

const planLimitTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Plan limit text cannot contain unsafe control characters."
  );

const planLimitEventRequestSchema = z
  .object({
    metric: z.enum([
      "teacher_seats",
      "students",
      "organization_teacher_seats",
      "organization_students"
    ]),
    status: z.enum(["warning", "blocked", "resolved"]),
    message: planLimitTextSchema,
    currentValue: z.number().int().min(0).max(1_000_000),
    limitValue: z.number().int().min(0).max(1_000_000),
    organizationUnitId: planLimitIdSchema.optional()
  })
  .strict()
  .superRefine((request, context) => {
    if (request.metric.startsWith("organization_") && !request.organizationUnitId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Organization plan limit events require an organization unit id.",
        path: ["organizationUnitId"]
      });
    }
  });

function planLimitAuditAction(status: PlanLimitEvent["status"]): AuditAction {
  if (status === "warning") {
    return "plan.limit.warning";
  }

  if (status === "resolved") {
    return "plan.limit.resolved";
  }

  return "plan.limit.blocked";
}

export function validatePlanLimitEventRequest(value: unknown): PlanLimitEventRequest {
  const result = planLimitEventRequestSchema.safeParse(value);

  if (!result.success) {
    throw new EnterpriseRepositoryError(
      400,
      `Enterprise plan limit event input is invalid: ${result.error.issues
        .map((issue) => issue.message)
        .join("; ")}`
    );
  }

  return result.data;
}

export async function recordEnterprisePlanLimitEvent<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  request: PlanLimitEventRequest;
  snapshot: EnterpriseSnapshot;
}): Promise<PlanLimitEvent> {
  const request = validatePlanLimitEventRequest(input.request);
  const organizationUsage = organizationUsageFor(
    input.snapshot.planUsage,
    request.organizationUnitId
  );
  const event: PlanLimitEvent = {
    id: `limit_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    metric: request.metric,
    status: request.status,
    message: request.message,
    currentValue: request.currentValue,
    limitValue: request.limitValue,
    organizationUnitId: request.organizationUnitId,
    organizationUnitName: organizationUsage?.organizationUnitName,
    createdAt: new Date().toISOString(),
    resolvedAt: request.status === "resolved" ? new Date().toISOString() : undefined,
    resolvedByName: request.status === "resolved" ? input.actor.name : undefined
  };

  await input.dependencies.updateState((currentState) => ({
    ...currentState,
    snapshot: {
      ...currentState.snapshot,
      planLimitEvents: [event, ...currentState.snapshot.planLimitEvents]
    },
    auditLog: [
      input.dependencies.createAuditLogEntry(
        input.actor,
        planLimitAuditAction(event.status),
        "plan_limit",
        event.id,
        {
          metric: event.metric,
          status: event.status,
          currentValue: event.currentValue,
          limitValue: event.limitValue,
          organizationUnitId: event.organizationUnitId || null
        }
      ),
      ...currentState.auditLog
    ]
  }));

  return event;
}

async function blockForPlanLimit<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  request: Omit<PlanLimitEventRequest, "status">;
  snapshot: EnterpriseSnapshot;
}): Promise<never> {
  await recordEnterprisePlanLimitEvent({
    actor: input.actor,
    dependencies: input.dependencies,
    request: {
      ...input.request,
      status: "blocked"
    },
    snapshot: input.snapshot
  });
  throw new EnterpriseRepositoryError(409, input.request.message);
}

export async function assertEnterpriseStaffSeatCapacity<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  organizationUnitId?: string;
  projectedAdditionalSeats: number;
  snapshot: EnterpriseSnapshot;
}): Promise<void> {
  if (input.projectedAdditionalSeats <= 0) {
    return;
  }

  const usage = computePlanUsage(input.snapshot);
  const violation = staffSeatCapacityViolation({
    tenantName: input.snapshot.tenant.name,
    usage,
    projectedAdditionalSeats: input.projectedAdditionalSeats,
    organizationUnitId: input.organizationUnitId
  });

  if (violation) {
    await blockForPlanLimit({
      actor: input.actor,
      dependencies: input.dependencies,
      request: violation,
      snapshot: input.snapshot
    });
  }
}

export async function assertEnterpriseStudentCapacity<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  organizationUnitId?: string;
  projectedAdditionalStudents: number;
  snapshot: EnterpriseSnapshot;
}): Promise<void> {
  if (input.projectedAdditionalStudents <= 0) {
    return;
  }

  const usage = computePlanUsage(input.snapshot);
  const violation = studentCapacityViolation({
    tenantName: input.snapshot.tenant.name,
    usage,
    projectedAdditionalStudents: input.projectedAdditionalStudents,
    organizationUnitId: input.organizationUnitId
  });

  if (violation) {
    await blockForPlanLimit({
      actor: input.actor,
      dependencies: input.dependencies,
      request: violation,
      snapshot: input.snapshot
    });
  }
}

export async function assertEnterpriseTenantPlanCapacity<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  request: UpdateTenantPlanInput;
  snapshot: EnterpriseSnapshot;
}): Promise<void> {
  const usage = computePlanUsage(input.snapshot);
  const violation = tenantPlanCapacityViolation(usage, input.request);

  if (violation) {
    await blockForPlanLimit({
      actor: input.actor,
      dependencies: input.dependencies,
      request: violation,
      snapshot: input.snapshot
    });
  }
}

export async function assertEnterpriseOrganizationPlanCapacity<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  dependencies: EnterprisePlanLimitWorkflowDependencies<Actor>;
  organizationUnitId: string;
  snapshot: EnterpriseSnapshot;
  studentLimit: number;
  teacherSeatLimit: number;
}): Promise<void> {
  const usage = computePlanUsage(input.snapshot);
  const violation = organizationPlanCapacityViolation({
    usage,
    organizationUnitId: input.organizationUnitId,
    teacherSeatLimit: input.teacherSeatLimit,
    studentLimit: input.studentLimit
  });

  if (violation) {
    await blockForPlanLimit({
      actor: input.actor,
      dependencies: input.dependencies,
      request: violation,
      snapshot: input.snapshot
    });
  }
}
