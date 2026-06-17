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
  severity: EnterpriseIncident["severity"];
  createdAt: string;
  ownerRole: EnterpriseRole;
  idSuffixFactory?: () => string;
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

  return [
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
}

function defaultIdSuffixFactory(): string {
  return randomUUID().slice(0, 8);
}
