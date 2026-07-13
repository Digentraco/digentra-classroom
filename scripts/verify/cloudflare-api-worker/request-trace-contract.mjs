import { Buffer } from "node:buffer";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const envelopeKeys = ["payload", "signature"];
const payloadKeys = [
  "method",
  "requestTargetSha256",
  "runId",
  "sequence",
  "status",
  "testFullNameSha256"
];
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const sha256Pattern = /^[a-f0-9]{64}$/u;

function exactKeys(value, expected) {
  return Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      JSON.stringify(Object.keys(value).sort()) === JSON.stringify(expected)
  );
}

function authorizationValid(authorization) {
  return Boolean(
    uuidPattern.test(authorization?.runId ?? "") &&
      sha256Pattern.test(authorization?.secretHex ?? "")
  );
}

function payloadValid(payload, runId) {
  return Boolean(
    exactKeys(payload, payloadKeys) &&
      payload.runId === runId &&
      Number.isInteger(payload.sequence) &&
      payload.sequence > 0 &&
      /^(?:DELETE|GET|PATCH|POST|PUT)$/u.test(payload.method) &&
      sha256Pattern.test(payload.requestTargetSha256) &&
      Number.isInteger(payload.status) &&
      payload.status >= 100 &&
      payload.status <= 599 &&
      sha256Pattern.test(payload.testFullNameSha256)
  );
}

function macInput(payload) {
  return [
    payload.runId,
    String(payload.sequence),
    payload.testFullNameSha256,
    payload.method,
    payload.requestTargetSha256,
    String(payload.status)
  ].join("\n");
}

function signatureFor(payload, secretHex) {
  return createHmac("sha256", Buffer.from(secretHex, "hex"))
    .update(macInput(payload))
    .digest("hex");
}

export function signWorkerRequestTraceEnvelope(input) {
  const payload = {
    ...input.record,
    runId: input.runId,
    sequence: input.sequence
  };
  if (!authorizationValid(input) || !payloadValid(payload, input.runId)) {
    throw new Error("Worker request trace envelope input is invalid");
  }
  return {
    payload,
    signature: signatureFor(payload, input.secretHex)
  };
}

export function verifyWorkerRequestTraceEnvelope(envelope, authorization) {
  if (
    !authorizationValid(authorization) ||
    !exactKeys(envelope, envelopeKeys) ||
    !payloadValid(envelope.payload, authorization.runId) ||
    typeof envelope.signature !== "string" ||
    !sha256Pattern.test(envelope.signature)
  ) {
    return { valid: false };
  }
  const expected = Buffer.from(
    signatureFor(envelope.payload, authorization.secretHex),
    "hex"
  );
  const actual = Buffer.from(envelope.signature, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { valid: false };
  }
  return { payload: envelope.payload, valid: true };
}

export function workerRequestTraceSequencesValid(records) {
  return Boolean(
    Array.isArray(records) &&
      records.length > 0 &&
      records.every(
        (record, index) =>
          record &&
          typeof record === "object" &&
          Number.isInteger(record.sequence) &&
          record.sequence === index + 1
      )
  );
}

export function summarizeWorkerTestDiagnostics(value) {
  const diagnostics = typeof value === "string" ? value : "";
  const normalized = diagnostics.replace(/\r\n?/gu, "\n");
  return {
    byteLength: Buffer.byteLength(diagnostics),
    lineCount: diagnostics.length === 0 ? 0 : normalized.split("\n").length,
    present: diagnostics.length > 0,
    sha256: createHash("sha256").update(diagnostics).digest("hex")
  };
}
