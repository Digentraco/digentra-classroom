import { describe, expect, it } from "vitest";
import { validateTabletopIncidentDrillManifest } from "../../scripts/verify/enterprise-tabletop-incident-drill-contract.mjs";

const now = "2026-06-20T10:00:00.000Z";

function validManifest() {
  return {
    conductedAt: "2026-06-19T09:00:00.000Z",
    drillId: "tabletop_drill_2026_q2_secops_release_readiness",
    facilitator: {
      name: "SecOps Duty Lead",
      role: "owner"
    },
    followUps: [
      {
        description: "Add SAST upload.",
        dueAt: "2026-07-15T12:00:00.000Z",
        id: "followup_sast",
        ownerTeam: "security",
        status: "open"
      },
      {
        description: "Bind deploy signatures.",
        dueAt: "2026-07-31T12:00:00.000Z",
        id: "followup_signing",
        ownerTeam: "cloudflare",
        status: "open"
      }
    ],
    nextDueAt: "2026-09-17T09:00:00.000Z",
    operationalEvidence: {
      auditActions: [
        "incident.created",
        "incident.runbook_step.updated",
        "incident.updated"
      ],
      externalKey: "incident_tabletop_2026_q2_secops_release_readiness",
      operationalRecordPayload: {
        category: "security",
        createdAt: "2026-06-19T09:00:00.000Z",
        description: "Simulated release gate failure.",
        dueAt: "2026-06-19T16:00:00.000Z",
        id: "incident_tabletop_2026_q2_secops_release_readiness",
        impact: "Promotion paused.",
        ownerRole: "owner",
        resolvedAt: "2026-06-19T11:05:00.000Z",
        runbookSteps: [
          "detect",
          "triage",
          "contain",
          "communicate",
          "restore",
          "postmortem"
        ].map((stage) => ({
          completedAt: "2026-06-19T11:00:00.000Z",
          dueAt: "2026-06-19T16:00:00.000Z",
          evidence: "work/enterprise-production-readiness-report.json",
          id: `incident_step_${stage}`,
          ownerRole: stage === "triage" ? "school_admin" : "owner",
          status: "completed",
          title: stage
        })),
        severity: "sev2",
        slaStatus: "resolved",
        status: "resolved",
        tenantId: "tenant_enterprise_readiness",
        timeline: [
          {
            actorId: "user_secops",
            actorName: "SecOps Duty Lead",
            createdAt: "2026-06-19T09:00:00.000Z",
            id: "timeline_created",
            message: "Created.",
            type: "created"
          },
          {
            actorId: "user_secops",
            actorName: "SecOps Duty Lead",
            createdAt: "2026-06-19T11:00:00.000Z",
            id: "timeline_runbook",
            message: "Runbook complete.",
            type: "runbook_updated"
          },
          {
            actorId: "user_secops",
            actorName: "SecOps Duty Lead",
            createdAt: "2026-06-19T11:05:00.000Z",
            id: "timeline_resolved",
            message: "Resolved.",
            type: "status_changed"
          }
        ],
        title: "Quarterly release-readiness tabletop drill",
        updatedAt: "2026-06-19T11:05:00.000Z"
      },
      recordType: "enterprise_incident",
      sourceAction: "tabletop_incident_drill",
      sourceReports: [
        "work/enterprise-secops-provenance-report.json",
        "work/enterprise-production-readiness-report.json",
        "work/enterprise-continuity-ledger-report.json"
      ]
    },
    participants: [
      ["security", "owner"],
      ["backend", "school_admin"],
      ["database", "owner"],
      ["frontend", "curriculum_lead"],
      ["mobile", "teacher"],
      ["cloudflare", "owner"]
    ].map(([team, role]) => ({
      responsibility: `${team} response`,
      role,
      team
    })),
    runbookStages: [
      "detect",
      "triage",
      "contain",
      "communicate",
      "restore",
      "postmortem"
    ].map((stage) => ({
      completedAt: "2026-06-19T11:00:00.000Z",
      evidence: ["work/enterprise-production-readiness-report.json"],
      id: stage,
      ownerRole: stage === "triage" ? "school_admin" : "owner",
      status: "completed",
      title: stage
    })),
    scenario: {
      category: "security",
      impact: "Tenant admins may see degraded enterprise operations.",
      owaspMappings: ["A09:2025", "API5:2023", "CICD-SEC-10"],
      severity: "sev2",
      title: "Release readiness gate detects cross-surface incident",
      trigger: "Production readiness detects a failing security gate."
    },
    schema: "digentra-tabletop-incident-drill-v1",
    tenantId: "tenant_enterprise_readiness"
  };
}

describe("enterprise tabletop incident drill contract", () => {
  it("accepts a current tabletop drill tied to incident operational evidence", () => {
    const validation = validateTabletopIncidentDrillManifest(validManifest(), { now });

    expect(validation).toMatchObject({
      cadenceDays: 90,
      secretFindings: [],
      valid: true,
      violations: []
    });
  });

  it("rejects overdue tabletop drills", () => {
    const validation = validateTabletopIncidentDrillManifest(validManifest(), {
      now: "2026-10-01T10:00:00.000Z"
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain("tabletop_incident_drill_overdue");
  });

  it("rejects future drill evidence or cadence windows that exceed policy", () => {
    const futureDrill = validManifest();
    futureDrill.conductedAt = "2026-06-20T10:06:00.000Z";

    expect(
      validateTabletopIncidentDrillManifest(futureDrill, { now }).violations
    ).toContain("tabletop_incident_drill_conducted_at_invalid");

    const invalidCadence = validManifest();
    invalidCadence.nextDueAt = "2026-10-01T09:00:00.000Z";
    const validation = validateTabletopIncidentDrillManifest(invalidCadence, {
      now: "2026-06-20T10:00:00.000Z"
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "tabletop_incident_drill_next_due_at_invalid"
    );
  });

  it("rejects incomplete participant coverage and unsafe source report paths", () => {
    const manifest = validManifest();
    manifest.participants = manifest.participants.map((participant) =>
      participant.team === "mobile"
        ? {
            ...participant,
            team: "support"
          }
        : participant
    );
    manifest.operationalEvidence.sourceReports = [
      "work/enterprise-secops-provenance-report.json",
      "https://evidence.example.invalid/production-readiness.json",
      "work/enterprise-continuity-ledger-report.json"
    ];

    const validation = validateTabletopIncidentDrillManifest(manifest, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "tabletop_incident_drill_required_participant_team_missing",
        "tabletop_incident_drill_source_reports_required"
      ])
    );
  });

  it("rejects missing operational evidence and secret-like manifest fields", () => {
    const manifest = validManifest() as Record<string, unknown>;
    manifest.operationalEvidence = {
      recordType: "review_task"
    };
    manifest.databaseUrl = "postgres://" + "user:pass@example.internal/prod";

    const validation = validateTabletopIncidentDrillManifest(manifest, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "tabletop_incident_drill_operational_record_type_invalid",
        "tabletop_incident_drill_source_action_required",
        "tabletop_incident_drill_operational_payload_required",
        "tabletop_incident_drill_must_not_contain_secret_material"
      ])
    );
    expect(validation.secretFindings).toEqual([
      {
        path: "$.databaseUrl",
        reason: "secret-like-key"
      }
    ]);
  });
});
