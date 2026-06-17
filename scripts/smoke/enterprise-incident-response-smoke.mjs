import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-incident-response-smoke" });

  try {
    const created = await request(api.baseUrl, "/api/enterprise/incidents", {
      method: "POST",
      requestPrefix: "incident_response_smoke",
      body: {
        title: "District SSO login disruption",
        description: "Staff login success rate dropped during launch readiness testing.",
        category: "identity",
        severity: "sev2",
        impact: "Teachers may be unable to access classroom resource generation.",
        createWorkOrder: true,
        note: "Smoke test incident drill."
      }
    });
    assert(created.status === 201, `Incident create expected 201, got ${created.status}.`);

    const incident = created.payload.result?.incident;
    const workOrder = created.payload.result?.workOrder;
    assert(incident?.id, "Incident create did not return incident.");
    assert(incident.workOrderId, "Incident did not link a remediation work order.");
    assert(workOrder?.category === "incident_response", "Incident work order category was not incident_response.");
    assert(created.payload.result.queue.active === 1, "Incident queue did not count one active incident.");

    const queue = await request(api.baseUrl, "/api/enterprise/incidents", {
      requestPrefix: "incident_response_smoke"
    });
    assert(queue.status === 200, `Incident queue expected 200, got ${queue.status}.`);
    assert(queue.payload.queue.active === 1, "Incident queue endpoint did not return the active incident.");

    const triaged = await request(
      api.baseUrl,
      `/api/enterprise/incidents/${encodeURIComponent(incident.id)}`,
      {
        method: "PATCH",
        requestPrefix: "incident_response_smoke",
        body: {
          status: "triaging",
          ownerUserId: "user_001",
          note: "Triage owner assigned."
        }
      }
    );
    assert(triaged.status === 200, `Incident triage expected 200, got ${triaged.status}.`);
    assert(triaged.payload.result.incident.status === "triaging", "Incident was not moved to triaging.");
    assert(triaged.payload.result.incident.acknowledgedAt, "Incident acknowledgement timestamp was not set.");

    const runbookStep = triaged.payload.result.incident.runbookSteps[0];
    const runbook = await request(
      api.baseUrl,
      `/api/enterprise/incidents/${encodeURIComponent(incident.id)}`,
      {
        method: "PATCH",
        requestPrefix: "incident_response_smoke",
        body: {
          status: "mitigating",
          runbookStepId: runbookStep.id,
          runbookStepStatus: "completed",
          evidence: "Identity provider health dashboard attached.",
          note: "Acknowledgement evidence captured."
        }
      }
    );
    assert(runbook.status === 200, `Runbook update expected 200, got ${runbook.status}.`);
    assert(
      runbook.payload.result.incident.runbookSteps[0].status === "completed",
      "Runbook step did not complete."
    );
    assert(runbook.payload.result.incident.status === "mitigating", "Incident did not move to mitigating.");

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "incident_response_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.operationsSummary.activeIncidents === 1,
      "Trust evidence did not include active incident count."
    );
    assert(
      trust.payload.packet.controls.some((control) => control.id === "incident_response"),
      "Trust evidence did not include incident response control."
    );

    const resolved = await request(
      api.baseUrl,
      `/api/enterprise/incidents/${encodeURIComponent(incident.id)}`,
      {
        method: "PATCH",
        requestPrefix: "incident_response_smoke",
        body: {
          status: "resolved",
          note: "Incident resolved after access recovery."
        }
      }
    );
    assert(resolved.status === 200, `Incident resolve expected 200, got ${resolved.status}.`);
    assert(resolved.payload.result.incident.status === "resolved", "Incident did not resolve.");
    assert(resolved.payload.result.queue.active === 0, "Resolved incident remained active.");
    assert(resolved.payload.result.workOrder?.status === "completed", "Linked work order was not closed.");

    const state = await readJson(api.stateFile);
    const actions = state.auditLog.map((entry) => entry.action);
    assert(actions.includes("incident.created"), "Incident creation audit was not recorded.");
    assert(actions.includes("incident.updated"), "Incident update audit was not recorded.");
    assert(actions.includes("incident.runbook_step.updated"), "Runbook step audit was not recorded.");
    assert(actions.includes("incident.work_order.created"), "Incident work order audit was not recorded.");

    printSmokeResult({
      incidentId: incident.id,
      workOrderId: incident.workOrderId,
      trustActiveIncidents: trust.payload.packet.operationsSummary.activeIncidents,
      finalStatus: resolved.payload.result.incident.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
