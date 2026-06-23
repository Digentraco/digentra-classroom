import type { EnterpriseOutboxEvent } from "../../src/features/enterprise/enterpriseAiJobs";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { assertEnterpriseIntegrationUrlAllowed } from "../enterprise/enterpriseIntegrationAllowlist";
import { signAiWebhookPayload } from "./aiWebhookSecurity";

interface AiOutboxDeliveryEnvelope {
  aggregateId?: string;
  aggregateType: string;
  attempts: number;
  createdAt: string;
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
  tenantId?: string;
}

function deliveryEndpointUrl(): string | undefined {
  return process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL?.trim() || undefined;
}

function deliveryEnvelope(event: EnterpriseOutboxEvent): AiOutboxDeliveryEnvelope {
  return {
    aggregateId: event.aggregateId,
    aggregateType: event.aggregateType,
    attempts: event.attempts,
    createdAt: event.createdAt,
    eventId: event.id,
    eventType: event.eventType,
    payload: event.payload,
    tenantId: event.tenantId
  };
}

export function hasConfiguredAiOutboxWebhookDestination(): boolean {
  return Boolean(deliveryEndpointUrl());
}

function deliverySigningSecret(): string | undefined {
  return process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET?.trim() || undefined;
}

export function assertConfiguredAiOutboxWebhookDelivery(): void {
  if (!deliveryEndpointUrl()) {
    throw new EnterpriseRepositoryError(409, "Enterprise AI outbox webhook destination is not configured.");
  }

  if (!deliverySigningSecret()) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise AI outbox webhook signing secret is not configured."
    );
  }
}

export async function dispatchAiOutboxEventToWebhook(
  event: EnterpriseOutboxEvent
): Promise<void> {
  assertConfiguredAiOutboxWebhookDelivery();
  const endpointUrl = deliveryEndpointUrl();

  if (!endpointUrl) {
    throw new EnterpriseRepositoryError(409, "Enterprise AI outbox webhook destination is not configured.");
  }

  const allowedEndpointUrl = assertEnterpriseIntegrationUrlAllowed({
    allowLocalDevelopment: true,
    purpose: "ai_outbox_webhook",
    url: endpointUrl
  });
  const body = deliveryEnvelope(event);
  const timestamp = new Date().toISOString();
  const secret = deliverySigningSecret();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-digentra-outbox-event-id": event.id,
    "x-digentra-outbox-event-type": event.eventType,
    "x-digentra-outbox-timestamp": timestamp
  };

  headers["x-digentra-outbox-signature"] = signAiWebhookPayload({
    payload: body,
    secret: secret!,
    timestamp
  });

  const response = await fetch(allowedEndpointUrl, {
    body: JSON.stringify(body),
    headers,
    method: "POST"
  });

  if (!response.ok) {
    throw new EnterpriseRepositoryError(
      502,
      `Enterprise AI outbox webhook delivery failed with status ${response.status}.`
    );
  }
}
