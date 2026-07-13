export interface WorkerRequestTraceRecord {
  method: string;
  requestTargetSha256: string;
  status: number;
  testFullNameSha256: string;
}

export interface WorkerRequestTracePayload extends WorkerRequestTraceRecord {
  runId: string;
  sequence: number;
}

export interface WorkerRequestTraceEnvelope {
  payload: WorkerRequestTracePayload;
  signature: string;
}

export interface WorkerRequestTraceAuthorization {
  runId: string;
  secretHex: string;
}

export function signWorkerRequestTraceEnvelope(
  input: WorkerRequestTraceAuthorization & {
    record: WorkerRequestTraceRecord;
    sequence: number;
  }
): WorkerRequestTraceEnvelope;

export function verifyWorkerRequestTraceEnvelope(
  envelope: unknown,
  authorization: WorkerRequestTraceAuthorization
): { payload: WorkerRequestTracePayload; valid: true } | { valid: false };

export function workerRequestTraceSequencesValid(
  records: Array<{ sequence: number }>
): boolean;

export interface WorkerTestDiagnosticSummary {
  byteLength: number;
  lineCount: number;
  present: boolean;
  sha256: string;
}

export function summarizeWorkerTestDiagnostics(
  value: unknown
): WorkerTestDiagnosticSummary;
