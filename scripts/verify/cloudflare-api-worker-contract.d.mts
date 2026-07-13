export interface WorkerBehaviorPathApi {
  isAbsolute(path: string): boolean;
  relative(from: string, to: string): string;
  resolve(...paths: string[]): string;
  sep?: string;
}

export function normalizeBehaviorTestPath(
  fileName: unknown,
  options?: {
    pathApi?: WorkerBehaviorPathApi;
    rootDir?: string;
  }
): string | undefined;

export function parseWorkerRequestTraceAuthorizationFromStdout(
  stdout: unknown,
  expectedRunId: unknown
): Readonly<{ runId: string; secretHex: string }> | undefined;
