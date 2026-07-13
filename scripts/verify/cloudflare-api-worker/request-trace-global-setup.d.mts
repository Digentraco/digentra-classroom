export const workerRequestTraceTestSecretFile: "test-secret";
export const workerRequestTraceVerifierAuthorizationPrefix: "DIGENTRA_WORKER_REQUEST_TRACE_AUTHORIZATION ";

export function materializeWorkerRequestTraceAuthorization(
  env?: Record<string, string | undefined>,
  secretHex?: string,
  writeAuthorization?: (message: string) => unknown
): Promise<
  | Readonly<{ authorizationDirectory: string; runId: string }>
  | undefined
>;

export default function workerRequestTraceGlobalSetup(): Promise<void>;
