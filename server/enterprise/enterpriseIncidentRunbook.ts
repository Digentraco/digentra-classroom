import { randomUUID } from "crypto";
import type {
  EnterpriseIncident,
  EnterpriseRole
} from "../../src/features/enterprise/types";
import {
  incidentDueAt,
  incidentResolutionHours
} from "./enterpriseIncidentReadModel";

export interface BuildIncidentRunbookStepsInput {
  category?: EnterpriseIncident["category"];
  createdAt: string;
  ownerRole: EnterpriseRole;
  idSuffixFactory?: () => string;
  severity: EnterpriseIncident["severity"];
}

export function buildIncidentRunbookSteps(
  input: BuildIncidentRunbookStepsInput
): EnterpriseIncident["runbookSteps"] {
  const createdTime = new Date(input.createdAt).getTime();
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();
  const stepDueAt = (hours: number) => new Date(baseTime + hours * 60 * 60 * 1000).toISOString();
  const acknowledgementHours = input.severity === "sev1" ? 0.5 : input.severity === "sev2" ? 2 : 8;
  const containmentHours = input.severity === "sev1" ? 2 : input.severity === "sev2" ? 8 : 24;
  const stepId = (name: string) =>
    `incident_step_${name}_${(input.idSuffixFactory ?? defaultIdSuffixFactory)()}`;

  const baseSteps: EnterpriseIncident["runbookSteps"] = [
    {
      id: stepId("ack"),
      title: "Acknowledge and assign accountable owner",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: stepDueAt(acknowledgementHours)
    },
    {
      id: stepId("contain"),
      title: "Contain impact and document affected users",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: stepDueAt(containmentHours)
    },
    {
      id: stepId("notify"),
      title: "Notify internal stakeholders and customer owner",
      ownerRole: "school_admin",
      status: "pending",
      dueAt: stepDueAt(Math.max(containmentHours, 12))
    },
    {
      id: stepId("remediate"),
      title: "Remediate root cause and link evidence",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: incidentDueAt(input.createdAt, input.severity)
    },
    {
      id: stepId("postmortem"),
      title: "Complete postmortem and prevention actions",
      ownerRole: "school_admin",
      status: "pending",
      dueAt: stepDueAt(incidentResolutionHours(input.severity) + 48)
    }
  ];

  if (input.category !== "ai_safety") {
    return baseSteps;
  }

  return [
    baseSteps[0]!,
    baseSteps[1]!,
    {
      id: stepId("ai_freeze"),
      title: "Freeze risky model policy and capture provider observability",
      ownerRole: "owner",
      status: "pending",
      dueAt: stepDueAt(containmentHours)
    },
    {
      id: stepId("ai_regression"),
      title: "Run AI evaluation regression harness and attach failing cases",
      ownerRole: "curriculum_lead",
      status: "pending",
      dueAt: stepDueAt(Math.max(containmentHours, 6))
    },
    {
      id: stepId("ai_failover"),
      title: "Apply provider failover, model rollback, or credential disablement",
      ownerRole: input.ownerRole,
      status: "pending",
      dueAt: stepDueAt(Math.max(containmentHours, 8))
    },
    baseSteps[2]!,
    baseSteps[3]!,
    baseSteps[4]!
  ];
}

function defaultIdSuffixFactory(): string {
  return randomUUID().slice(0, 8);
}
