import type { AiProviderKey } from "./types";
import { redactEnterpriseKnownCredentialText } from "../../../src/features/enterprise/enterpriseSecretTextRedaction";

export type AiProviderOperation = "cancel" | "generate" | "repair" | "result" | "status" | "submit";

interface AiProviderResilienceEnv {
  AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD?: string;
  AI_PROVIDER_CIRCUIT_OPEN_MS?: string;
  AI_PROVIDER_CIRCUIT_WINDOW_MS?: string;
  AI_PROVIDER_BULKHEAD_MAX_CONCURRENT?: string;
  AI_PROVIDER_RETRY_BACKOFF_MS?: string;
  AI_PROVIDER_RETRY_MAX_ATTEMPTS?: string;
  AI_PROVIDER_TIMEOUT_MS?: string;
  [key: string]: string | undefined;
}

interface AiProviderCircuitState {
  active: number;
  failures: number[];
  openedUntilMs?: number;
}

export interface AiProviderResiliencePolicy {
  bulkheadMaxConcurrent: number;
  circuitFailureThreshold: number;
  circuitOpenMs: number;
  circuitWindowMs: number;
  retryBackoffMs: number;
  retryMaxAttempts: number;
  timeoutMs: number;
}

const defaultPolicy: AiProviderResiliencePolicy = {
  bulkheadMaxConcurrent: 20,
  circuitFailureThreshold: 5,
  circuitOpenMs: 30_000,
  circuitWindowMs: 60_000,
  retryBackoffMs: 250,
  retryMaxAttempts: 2,
  timeoutMs: 60_000
};

const circuitStates = new Map<string, AiProviderCircuitState>();
const redacted = "[redacted]";

export class AiProviderTimeoutError extends Error {
  constructor(
    public readonly providerKey: AiProviderKey,
    public readonly operation: AiProviderOperation,
    public readonly timeoutMs: number
  ) {
    super(`AI provider ${providerKey} ${operation} timed out after ${timeoutMs}ms.`);
    this.name = "AiProviderTimeoutError";
  }
}

export class AiProviderCircuitOpenError extends Error {
  constructor(
    public readonly providerKey: AiProviderKey,
    public readonly operation: AiProviderOperation,
    public readonly retryAfterMs: number
  ) {
    super(`AI provider ${providerKey} ${operation} circuit is open.`);
    this.name = "AiProviderCircuitOpenError";
  }
}

export class AiProviderBulkheadRejectedError extends Error {
  constructor(
    public readonly providerKey: AiProviderKey,
    public readonly operation: AiProviderOperation,
    public readonly maxConcurrent: number
  ) {
    super(
      `AI provider ${providerKey} ${operation} bulkhead rejected request at ${maxConcurrent} concurrent operation(s).`
    );
    this.name = "AiProviderBulkheadRejectedError";
  }
}

function parsePositiveInteger(
  env: AiProviderResilienceEnv,
  key: keyof AiProviderResilienceEnv,
  fallback: number
): number {
  const raw = env[key]?.trim();

  if (!raw) {
    return fallback;
  }

  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function aiProviderResiliencePolicy(
  env: AiProviderResilienceEnv = process.env
): AiProviderResiliencePolicy {
  return {
    bulkheadMaxConcurrent: parsePositiveInteger(
      env,
      "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
      defaultPolicy.bulkheadMaxConcurrent
    ),
    circuitFailureThreshold: parsePositiveInteger(
      env,
      "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
      defaultPolicy.circuitFailureThreshold
    ),
    circuitOpenMs: parsePositiveInteger(
      env,
      "AI_PROVIDER_CIRCUIT_OPEN_MS",
      defaultPolicy.circuitOpenMs
    ),
    circuitWindowMs: parsePositiveInteger(
      env,
      "AI_PROVIDER_CIRCUIT_WINDOW_MS",
      defaultPolicy.circuitWindowMs
    ),
    retryBackoffMs: parsePositiveInteger(
      env,
      "AI_PROVIDER_RETRY_BACKOFF_MS",
      defaultPolicy.retryBackoffMs
    ),
    retryMaxAttempts: parsePositiveInteger(
      env,
      "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
      defaultPolicy.retryMaxAttempts
    ),
    timeoutMs: parsePositiveInteger(env, "AI_PROVIDER_TIMEOUT_MS", defaultPolicy.timeoutMs)
  };
}

function circuitKey(providerKey: AiProviderKey, operation: AiProviderOperation): string {
  return `${providerKey}:${operation}`;
}

function currentCircuitState(providerKey: AiProviderKey, operation: AiProviderOperation) {
  const key = circuitKey(providerKey, operation);
  const state = circuitStates.get(key) ?? { active: 0, failures: [] };
  circuitStates.set(key, state);
  return state;
}

function recentFailures(failures: number[], nowMs: number, windowMs: number): number[] {
  return failures.filter((failureAtMs) => nowMs - failureAtMs <= windowMs);
}

function assertCircuitClosed(input: {
  nowMs: number;
  operation: AiProviderOperation;
  providerKey: AiProviderKey;
  state: AiProviderCircuitState;
}): void {
  if (!input.state.openedUntilMs) {
    return;
  }

  if (input.state.openedUntilMs > input.nowMs) {
    throw new AiProviderCircuitOpenError(
      input.providerKey,
      input.operation,
      input.state.openedUntilMs - input.nowMs
    );
  }

  input.state.openedUntilMs = undefined;
  input.state.failures = [];
}

function recordProviderSuccess(state: AiProviderCircuitState): void {
  state.failures = [];
  state.openedUntilMs = undefined;
}

function recordProviderFailure(input: {
  nowMs: number;
  policy: AiProviderResiliencePolicy;
  state: AiProviderCircuitState;
}): void {
  input.state.failures = recentFailures(
    [...input.state.failures, input.nowMs],
    input.nowMs,
    input.policy.circuitWindowMs
  );

  if (input.state.failures.length >= input.policy.circuitFailureThreshold) {
    input.state.failures = [];
    input.state.openedUntilMs = input.nowMs + input.policy.circuitOpenMs;
  }
}

function acquireProviderSlot(input: {
  operation: AiProviderOperation;
  policy: AiProviderResiliencePolicy;
  providerKey: AiProviderKey;
  state: AiProviderCircuitState;
}): () => void {
  if (input.state.active >= input.policy.bulkheadMaxConcurrent) {
    throw new AiProviderBulkheadRejectedError(
      input.providerKey,
      input.operation,
      input.policy.bulkheadMaxConcurrent
    );
  }

  input.state.active += 1;

  return () => {
    input.state.active = Math.max(0, input.state.active - 1);
  };
}

function shouldRetryOperation(operation: AiProviderOperation): boolean {
  return operation !== "submit";
}

function shouldRetryError(error: unknown): boolean {
  return !(
    error instanceof AiProviderBulkheadRejectedError ||
    error instanceof AiProviderCircuitOpenError
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function withTimeout<T>(input: {
  execute: (signal: AbortSignal) => Promise<T>;
  operation: AiProviderOperation;
  providerKey: AiProviderKey;
  timeoutMs: number;
}): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abortController = new AbortController();
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      abortController.abort();
      reject(new AiProviderTimeoutError(input.providerKey, input.operation, input.timeoutMs));
    }, input.timeoutMs);
  });

  try {
    return await Promise.race([input.execute(abortController.signal), timeout]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function withAiProviderResilience<T>(input: {
  execute: (signal: AbortSignal) => Promise<T>;
  operation: AiProviderOperation;
  policy?: AiProviderResiliencePolicy;
  providerKey: AiProviderKey;
}): Promise<T> {
  const policy = input.policy ?? aiProviderResiliencePolicy();
  const state = currentCircuitState(input.providerKey, input.operation);
  const nowMs = Date.now();

  assertCircuitClosed({
    nowMs,
    operation: input.operation,
    providerKey: input.providerKey,
    state
  });

  const releaseSlot = acquireProviderSlot({
    operation: input.operation,
    policy,
    providerKey: input.providerKey,
    state
  });

  try {
    let lastError: unknown;
    const maxAttempts = shouldRetryOperation(input.operation) ? policy.retryMaxAttempts : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await withTimeout({
          execute: input.execute,
          operation: input.operation,
          providerKey: input.providerKey,
          timeoutMs: policy.timeoutMs
        });
        recordProviderSuccess(state);
        return result;
      } catch (error) {
        lastError = error;

        if (attempt >= maxAttempts || !shouldRetryError(error)) {
          break;
        }

        await delay(policy.retryBackoffMs * attempt);
      }
    }

    throw lastError;
  } catch (error) {
    if (!(error instanceof AiProviderBulkheadRejectedError)) {
      recordProviderFailure({
        nowMs: Date.now(),
        policy,
        state
      });
    }

    throw error;
  } finally {
    releaseSlot();
  }
}

export function resetAiProviderCircuitBreakers(): void {
  circuitStates.clear();
}

function shouldRedactKey(key: string): boolean {
  const normalizedKey = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

  return /(^|[_-])(api[_-]?key|authorization|bearer|secret|token|password|credential|signature|webhook|prompt|input|content|output[_-]?text|data|logs|b64|base64|binary)([_-]|$)/i.test(
    normalizedKey
  );
}

function redactString(value: string): string {
  return redactEnterpriseKnownCredentialText(value, redacted)
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/gi, redacted)
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/gi, `Bearer ${redacted}`)
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/gi, `Basic ${redacted}`)
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/gi, `$1=${redacted}`)
    .replace(/https?:\/\/([^/\s:@]+):([^/\s@]+)@/gi, "https://[redacted]@")
    .slice(0, 2_000);
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === "string") {
    return redactString(value);
  }

  if (typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return "[circular]";
  }

  if (depth > 6) {
    return "[truncated]";
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};

  for (const [key, nestedValue] of Object.entries(value).slice(0, 80)) {
    output[key] = shouldRedactKey(key)
      ? redacted
      : redactValue(nestedValue, depth + 1, seen);
  }

  return output;
}

export function redactAiProviderPayload(value: unknown): unknown {
  return redactValue(value, 0, new WeakSet<object>());
}

export function redactAiProviderErrorMessage(message: string): string {
  const trimmed = redactString(message).trim();

  return trimmed || "AI provider request failed.";
}
