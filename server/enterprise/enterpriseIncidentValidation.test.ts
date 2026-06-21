import { describe, expect, it } from "vitest";
import {
  validateCreateEnterpriseIncidentInput,
  validateUpdateEnterpriseIncidentInput
} from "./enterpriseIncidentValidation";

describe("enterprise incident validation", () => {
  it("accepts canonical incident creation and update payloads", () => {
    expect(
      validateCreateEnterpriseIncidentInput({
        category: "security",
        createWorkOrder: true,
        description: "  Identity provider token validation is failing. ",
        impact: "  Staff cannot complete launch sign-in. ",
        note: "  Opened from production monitor. ",
        ownerUserId: " admin_001 ",
        severity: "sev2",
        sourceEntityId: " sso_readiness ",
        sourceEntityType: " launch_gate ",
        title: "  SSO launch outage "
      })
    ).toEqual({
      category: "security",
      createWorkOrder: true,
      description: "Identity provider token validation is failing.",
      impact: "Staff cannot complete launch sign-in.",
      note: "Opened from production monitor.",
      ownerUserId: "admin_001",
      severity: "sev2",
      sourceEntityId: "sso_readiness",
      sourceEntityType: "launch_gate",
      title: "SSO launch outage"
    });

    expect(
      validateUpdateEnterpriseIncidentInput({
        evidence: "  Vendor incident bridge attached. ",
        id: " incident_unit ",
        note: "  Step completed by command center. ",
        runbookStepId: " step_ack ",
        runbookStepStatus: "completed",
        severity: "sev1",
        status: "mitigating"
      })
    ).toEqual({
      evidence: "Vendor incident bridge attached.",
      id: "incident_unit",
      note: "Step completed by command center.",
      runbookStepId: "step_ack",
      runbookStepStatus: "completed",
      severity: "sev1",
      status: "mitigating"
    });
  });

  it("rejects malformed incident creation payloads before incident workflows run", () => {
    const cases: [() => unknown, string][] = [
      [
        () =>
          validateCreateEnterpriseIncidentInput({
            category: "security",
            description: "Token validation failed.",
            severity: "sev2",
            tenantId: "tenant_spoof",
            title: "SSO launch outage"
          }),
        "Enterprise incident creation input is invalid"
      ],
      [
        () =>
          validateCreateEnterpriseIncidentInput({
            category: "security",
            description: "Bad\u0000incident description",
            severity: "sev2",
            title: "SSO launch outage"
          }),
        "Incident text cannot contain unsafe control characters."
      ],
      [
        () =>
          validateCreateEnterpriseIncidentInput({
            category: "security",
            description: "Token validation failed.",
            ownerUserId: "../admin",
            severity: "sev2",
            title: "SSO launch outage"
          }),
        "Incident identifiers must be stable safe identifiers."
      ]
    ];

    for (const [attempt, message] of cases) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects no-op or incomplete incident update payloads before incident workflows run", () => {
    const cases: [() => unknown, string][] = [
      [
        () => validateUpdateEnterpriseIncidentInput({ id: "incident_unit" }),
        "Enterprise incident updates require at least one incident change."
      ],
      [
        () =>
          validateUpdateEnterpriseIncidentInput({
            id: "incident_unit",
            note: "Reviewed but no change requested."
          }),
        "Enterprise incident updates require at least one incident change."
      ],
      [
        () =>
          validateUpdateEnterpriseIncidentInput({
            evidence: "Attached bridge log.",
            id: "incident_unit",
            runbookStepId: "step_ack"
          }),
        "Enterprise incident runbook updates require both step id and status."
      ],
      [
        () =>
          validateUpdateEnterpriseIncidentInput({
            id: "incident_unit",
            runbookStepStatus: "completed"
          }),
        "Enterprise incident runbook updates require both step id and status."
      ],
      [
        () =>
          validateUpdateEnterpriseIncidentInput({
            id: "../incident_unit",
            status: "resolved"
          }),
        "Incident identifiers must be stable safe identifiers."
      ],
      [
        () =>
          validateUpdateEnterpriseIncidentInput({
            id: "incident_unit",
            note: "Bad\u0007note",
            status: "resolved"
          }),
        "Incident text cannot contain unsafe control characters."
      ]
    ];

    for (const [attempt, message] of cases) {
      expect(attempt).toThrow(message);
    }
  });
});
