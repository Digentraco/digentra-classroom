import { closePostgresPool } from "../db/pool";

export type ShutdownSignal = "SIGINT" | "SIGTERM";

export interface ApiServerLifecycleProcess {
  off?: (signal: ShutdownSignal, listener: (signal: ShutdownSignal) => void) => void;
  once: (signal: ShutdownSignal, listener: (signal: ShutdownSignal) => void) => void;
  removeListener?: (
    signal: ShutdownSignal,
    listener: (signal: ShutdownSignal) => void
  ) => void;
}

export interface ApiServerLifecycleLogger {
  error: (...args: unknown[]) => void;
  log: (...args: unknown[]) => void;
}

export interface ApiHttpServer {
  close: (callback?: (error?: Error) => void) => unknown;
}

export interface RegisterGracefulShutdownOptions {
  closePostgresPoolFn?: () => Promise<void>;
  exit?: (code: number) => void;
  logger?: ApiServerLifecycleLogger;
  processTarget?: ApiServerLifecycleProcess;
  shutdownGraceMs?: number;
  signals?: ShutdownSignal[];
}

let apiDraining = false;

export function beginApiDraining(): void {
  apiDraining = true;
}

export function isApiDraining(): boolean {
  return apiDraining;
}

export function resetApiLifecycleForTests(): void {
  apiDraining = false;
}

function removeSignalListener(
  processTarget: ApiServerLifecycleProcess,
  signal: ShutdownSignal,
  listener: (signal: ShutdownSignal) => void
): void {
  if (processTarget.off) {
    processTarget.off(signal, listener);
    return;
  }

  processTarget.removeListener?.(signal, listener);
}

export function registerGracefulShutdown(
  server: ApiHttpServer,
  options: RegisterGracefulShutdownOptions = {}
): () => void {
  const closePool = options.closePostgresPoolFn ?? closePostgresPool;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const logger = options.logger ?? console;
  const processTarget = options.processTarget ?? process;
  const shutdownGraceMs = options.shutdownGraceMs ?? 30_000;
  const signals = options.signals ?? ["SIGTERM", "SIGINT"];
  let shuttingDown = false;

  const shutdown = (signal: ShutdownSignal) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    beginApiDraining();
    logger.log(`Digentra Classroom API received ${signal}; draining readiness.`);
    let shutdownFinished = false;

    const forceExitTimer = setTimeout(() => {
      logger.error(
        `Digentra Classroom API shutdown exceeded ${shutdownGraceMs}ms; forcing exit.`
      );
      finishShutdown(1);
    }, shutdownGraceMs) as ReturnType<typeof setTimeout> & { unref?: () => void };
    forceExitTimer.unref?.();

    function finishShutdown(code: number): void {
      if (shutdownFinished) {
        return;
      }

      shutdownFinished = true;
      clearTimeout(forceExitTimer);
      exit(code);
    }

    server.close(async (error?: Error) => {
      try {
        if (error) {
          throw error;
        }

        await closePool();
        logger.log("Digentra Classroom API shutdown completed.");
        finishShutdown(0);
      } catch (shutdownError) {
        logger.error("Digentra Classroom API shutdown failed.", shutdownError);
        finishShutdown(1);
      }
    });
  };

  for (const signal of signals) {
    processTarget.once(signal, shutdown);
  }

  return () => {
    for (const signal of signals) {
      removeSignalListener(processTarget, signal, shutdown);
    }
  };
}
