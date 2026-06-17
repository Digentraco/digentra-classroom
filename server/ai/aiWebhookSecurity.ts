import { createHmac, timingSafeEqual } from "crypto";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

export function signAiWebhookPayload(input: {
  payload: unknown;
  secret: string;
  timestamp: string;
}): string {
  return `sha256=${createHmac("sha256", input.secret)
    .update(`${input.timestamp}.${canonicalJson(input.payload)}`)
    .digest("hex")}`;
}

export function verifyAiWebhookSignature(input: {
  payload: unknown;
  secret?: string;
  signature: string;
  timestamp: string;
}): void {
  if (!input.secret?.trim()) {
    throw new EnterpriseRepositoryError(409, "AI provider webhook secret is not configured.");
  }

  const timestampMs = Date.parse(input.timestamp);

  if (!Number.isFinite(timestampMs)) {
    throw new EnterpriseRepositoryError(400, "AI provider webhook timestamp is invalid.");
  }

  if (Math.abs(Date.now() - timestampMs) > 10 * 60 * 1000) {
    throw new EnterpriseRepositoryError(401, "AI provider webhook timestamp is outside the replay window.");
  }

  const providedSignature = input.signature.trim().replace(/^sha256=/i, "");
  const expectedSignature = signAiWebhookPayload({
    payload: input.payload,
    secret: input.secret,
    timestamp: input.timestamp
  }).replace(/^sha256=/i, "");
  const provided = Buffer.from(providedSignature, "hex");
  const expected = Buffer.from(expectedSignature, "hex");

  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    throw new EnterpriseRepositoryError(401, "AI provider webhook signature is invalid.");
  }
}
