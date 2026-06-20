import { createHmac } from "node:crypto";
import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

function signWebhook({ secret, timestamp, body }) {
  const payload = canonicalJson({
    deprovisionMissingUsers: Boolean(body.deprovisionMissingUsers),
    users: body.users
  });

  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex")}`;
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-idp-automation-smoke" });
  const webhookSecret = "northview-idp-smoke-secret-2026";

  try {
    const jobPayload = {
      providerName: "Google Workspace SCIM",
      enabled: true,
      frequency: "daily",
      mode: "apply",
      webhookEnabled: true,
      webhookSecret,
      sampleUsers: [
        {
          email: "automation.admin@northview.edu",
          name: "Automation Admin",
          status: "active",
          groups: ["northview-admins"],
          organizationUnitId: "org_district_northview"
        }
      ]
    };
    const createJob = await request(api.baseUrl, "/api/enterprise/security/idp-directory-sync/jobs", {
      method: "POST",
      body: jobPayload,
      requestPrefix: "idp_automation_smoke"
    });
    assert(createJob.status === 201, `IdP job create expected 201, got ${createJob.status}.`);

    const job = createJob.payload.snapshot.idpDirectorySyncJobs[0];
    assert(job?.webhookSecretConfigured === true, "IdP job should mark webhook secret configured.");
    assert(!Object.hasOwn(job, "webhookSecret"), "IdP job secret leaked in API snapshot.");

    const scheduledRun = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/jobs/${encodeURIComponent(job.id)}/run`,
      {
        method: "POST",
        body: { trigger: "scheduled" },
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(scheduledRun.status === 201, `Scheduled IdP run expected 201, got ${scheduledRun.status}.`);
    assert(scheduledRun.payload.syncRun.trigger === "scheduled", "Scheduled run trigger was not recorded.");
    assert(
      scheduledRun.payload.event?.status === "completed",
      "Scheduled run did not complete its queued IdP event."
    );
    assert(
      scheduledRun.payload.job.lastRunStatus === "completed",
      "Scheduled run did not update job lastRunStatus."
    );

    const webhookBody = {
      deprovisionMissingUsers: false,
      users: [
        {
          email: "webhook.admin@northview.edu",
          name: "Webhook Admin",
          status: "active",
          groups: ["northview-admins"],
          organizationUnitId: "org_district_northview"
        }
      ]
    };
    const timestamp = new Date().toISOString();
    const signature = signWebhook({ secret: webhookSecret, timestamp, body: webhookBody });
    const webhook = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/webhook/${encodeURIComponent(job.id)}`,
      {
        method: "POST",
        body: webhookBody,
        headers: {
          "x-digentra-idp-timestamp": timestamp,
          "x-digentra-idp-signature": signature
        },
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(webhook.status === 202, `Signed webhook expected 202, got ${webhook.status}.`);
    assert(webhook.payload.syncRun.trigger === "webhook", "Webhook run trigger was not recorded.");
    assert(webhook.payload.event?.status === "completed", "Signed webhook event did not complete.");
    assert(!Object.hasOwn(webhook.payload.job, "webhookSecret"), "Webhook response leaked secret.");

    const rejectedWebhook = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/webhook/${encodeURIComponent(job.id)}`,
      {
        method: "POST",
        body: webhookBody,
        headers: {
          "x-digentra-idp-timestamp": new Date().toISOString(),
          "x-digentra-idp-signature": `sha256=${"0".repeat(64)}`
        },
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(rejectedWebhook.status === 401, `Invalid webhook expected 401, got ${rejectedWebhook.status}.`);

    const blockedWebhookBody = {
      deprovisionMissingUsers: false,
      users: [
        {
          email: "blocked.admin@outside.example",
          name: "Blocked Admin",
          status: "active",
          groups: ["northview-admins"]
        }
      ]
    };
    const blockedTimestamp = new Date().toISOString();
    const blockedSignature = signWebhook({
      secret: webhookSecret,
      timestamp: blockedTimestamp,
      body: blockedWebhookBody
    });
    const blockedWebhook = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/webhook/${encodeURIComponent(job.id)}`,
      {
        method: "POST",
        body: blockedWebhookBody,
        headers: {
          "x-digentra-idp-timestamp": blockedTimestamp,
          "x-digentra-idp-signature": blockedSignature
        },
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(blockedWebhook.status === 200, `Blocked webhook expected 200, got ${blockedWebhook.status}.`);
    assert(blockedWebhook.payload.syncRun.status === "blocked", "Blocked webhook did not create a blocked sync run.");
    assert(
      blockedWebhook.payload.event?.status === "retrying",
      "Blocked webhook event did not enter retrying status."
    );

    const retryOnce = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/events/${encodeURIComponent(blockedWebhook.payload.event.id)}/retry`,
      {
        method: "POST",
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(retryOnce.status === 202, `First retry expected 202, got ${retryOnce.status}.`);
    assert(retryOnce.payload.event.status === "retrying", "First retry should keep event retrying.");
    assert(retryOnce.payload.event.attempts === 2, "First retry did not increment event attempts.");

    const retryTwice = await request(
      api.baseUrl,
      `/api/enterprise/security/idp-directory-sync/events/${encodeURIComponent(blockedWebhook.payload.event.id)}/retry`,
      {
        method: "POST",
        requestPrefix: "idp_automation_smoke"
      }
    );
    assert(retryTwice.status === 202, `Final retry expected 202, got ${retryTwice.status}.`);
    assert(retryTwice.payload.event.status === "dead_letter", "Final retry did not dead-letter the event.");
    assert(retryTwice.payload.event.attempts === 3, "Final retry did not record three attempts.");

    const state = await readJson(api.stateFile);
    const rawJob = state.snapshot.idpDirectorySyncJobs.find((item) => item.id === job.id);
    const webhookTeacher = state.snapshot.teachers.find(
      (teacher) => teacher.email === "webhook.admin@northview.edu"
    );
    const scheduledRunAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_sync.run" &&
        entry.metadata?.jobId === job.id &&
        entry.metadata?.trigger === "scheduled"
    );
    const webhookAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_sync.webhook_received" &&
        entry.entityId === job.id &&
        entry.metadata?.syncRunId === webhook.payload.syncRun.id
    );
    const queuedEventAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_event.queued" &&
        entry.metadata?.payloadHash === blockedWebhook.payload.event.payloadHash
    );
    const retriedEventAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_event.retried" &&
        entry.entityId === blockedWebhook.payload.event.id &&
        entry.metadata?.attempt === 2
    );
    const deadLetterAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_event.dead_lettered" &&
        entry.entityId === blockedWebhook.payload.event.id
    );
    const deadLetterEvent = state.snapshot.idpDirectoryEventQueue.find(
      (event) => event.id === blockedWebhook.payload.event.id
    );

    assert(rawJob?.webhookSecret === webhookSecret, "Raw backend state did not retain webhook secret.");
    assert(webhookTeacher?.status === "active", "Signed webhook did not provision staff.");
    assert(scheduledRunAudit, "Scheduled IdP run audit was not recorded.");
    assert(webhookAudit, "Webhook receipt audit was not recorded.");
    assert(queuedEventAudit, "Queued IdP event audit was not recorded.");
    assert(retriedEventAudit, "Retried IdP event audit was not recorded.");
    assert(deadLetterAudit, "Dead-letter IdP event audit was not recorded.");
    assert(deadLetterEvent?.status === "dead_letter", "Dead-letter event was not retained in queue state.");

    printSmokeResult({
      deadLetterEventId: deadLetterEvent.id,
      invalidWebhookStatus: rejectedWebhook.status,
      jobId: job.id,
      scheduledRunId: scheduledRun.payload.syncRun.id,
      scheduledEventId: scheduledRun.payload.event.id,
      webhookRunId: webhook.payload.syncRun.id,
      webhookEventId: webhook.payload.event.id,
      webhookTeacherId: webhookTeacher.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
