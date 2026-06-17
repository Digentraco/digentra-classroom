import type { EnterpriseOutboxEvent } from "../../src/features/enterprise/enterpriseAiJobs";
import {
  claimAiOutboxEvents,
  recordAiOutboxDispatchFailure,
  recordAiOutboxDispatchSuccess
} from "./aiJobRepository";

export type EnterpriseAiOutboxDispatchOutcome = "sent" | "retrying" | "failed";

export interface EnterpriseAiOutboxDispatchAttempt {
  errorMessage?: string;
  event: EnterpriseOutboxEvent;
  outcome: EnterpriseAiOutboxDispatchOutcome;
}

export interface DispatchEnterpriseAiOutboxBatchInput {
  dispatchEvent: (event: EnterpriseOutboxEvent) => Promise<void>;
  limit?: number;
  maxAttempts?: number;
  retryBaseDelaySeconds?: number;
  retryMaxDelaySeconds?: number;
  staleProcessingSeconds?: number;
  tenantExternalKey: string;
}

export interface DispatchEnterpriseAiOutboxBatchResult {
  attempts: EnterpriseAiOutboxDispatchAttempt[];
  claimed: number;
  failed: number;
  retrying: number;
  sent: number;
}

function errorMessageFrom(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Enterprise AI outbox dispatch failed.";
}

export function enterpriseAiOutboxRetryDelaySeconds(input: {
  attempt: number;
  baseDelaySeconds?: number;
  maxDelaySeconds?: number;
}): number {
  const baseDelaySeconds = input.baseDelaySeconds ?? 30;
  const maxDelaySeconds = input.maxDelaySeconds ?? 3_600;
  const attempt = Math.max(1, Math.trunc(input.attempt));
  const exponentialDelay = baseDelaySeconds * 2 ** Math.max(0, attempt - 1);

  return Math.min(exponentialDelay, maxDelaySeconds);
}

export async function dispatchEnterpriseAiOutboxBatch(
  input: DispatchEnterpriseAiOutboxBatchInput
): Promise<DispatchEnterpriseAiOutboxBatchResult> {
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? 5));
  const claimedEvents = await claimAiOutboxEvents({
    limit: input.limit,
    staleProcessingSeconds: input.staleProcessingSeconds,
    tenantExternalKey: input.tenantExternalKey
  });
  const attempts: EnterpriseAiOutboxDispatchAttempt[] = [];

  for (const claimedEvent of claimedEvents) {
    try {
      await input.dispatchEvent(claimedEvent);
      const event = await recordAiOutboxDispatchSuccess({
        outboxEventId: claimedEvent.id,
        tenantExternalKey: input.tenantExternalKey
      });
      attempts.push({
        event,
        outcome: "sent"
      });
    } catch (error) {
      const errorMessage = errorMessageFrom(error);
      const exhausted = claimedEvent.attempts >= maxAttempts;
      const event = await recordAiOutboxDispatchFailure({
        errorMessage,
        exhausted,
        outboxEventId: claimedEvent.id,
        retryAfterSeconds: enterpriseAiOutboxRetryDelaySeconds({
          attempt: claimedEvent.attempts,
          baseDelaySeconds: input.retryBaseDelaySeconds,
          maxDelaySeconds: input.retryMaxDelaySeconds
        }),
        tenantExternalKey: input.tenantExternalKey
      });
      attempts.push({
        errorMessage,
        event,
        outcome: exhausted ? "failed" : "retrying"
      });
    }
  }

  return {
    attempts,
    claimed: claimedEvents.length,
    failed: attempts.filter((attempt) => attempt.outcome === "failed").length,
    retrying: attempts.filter((attempt) => attempt.outcome === "retrying").length,
    sent: attempts.filter((attempt) => attempt.outcome === "sent").length
  };
}
