import { describe, expect, it, vi } from "vitest";
import {
  beginApiDraining,
  isApiDraining,
  registerGracefulShutdown,
  resetApiLifecycleForTests,
  type ShutdownSignal
} from "./apiServerLifecycle";

function createProcessTarget() {
  const handlers = new Map<ShutdownSignal, (signal: ShutdownSignal) => void>();

  return {
    handlers,
    processTarget: {
      off: vi.fn((signal: ShutdownSignal) => {
        handlers.delete(signal);
      }),
      once: vi.fn((signal: ShutdownSignal, handler: (signal: ShutdownSignal) => void) => {
        handlers.set(signal, handler);
      })
    }
  };
}

describe("api server lifecycle", () => {
  it("marks readiness draining, closes HTTP server, drains PostgreSQL, and exits cleanly", async () => {
    resetApiLifecycleForTests();
    const { handlers, processTarget } = createProcessTarget();
    const closePostgresPoolFn = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const logger = { error: vi.fn(), log: vi.fn() };
    const server = {
      close: vi.fn((callback?: (error?: Error) => void) => callback?.())
    };

    registerGracefulShutdown(server, {
      closePostgresPoolFn,
      exit,
      logger,
      processTarget
    });

    handlers.get("SIGTERM")?.("SIGTERM");
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));

    expect(isApiDraining()).toBe(true);
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(closePostgresPoolFn).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("exits with failure when HTTP close fails", async () => {
    resetApiLifecycleForTests();
    const { handlers, processTarget } = createProcessTarget();
    const closePostgresPoolFn = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const logger = { error: vi.fn(), log: vi.fn() };
    const server = {
      close: vi.fn((callback?: (error?: Error) => void) => {
        callback?.(new Error("close failed"));
      })
    };

    registerGracefulShutdown(server, {
      closePostgresPoolFn,
      exit,
      logger,
      processTarget
    });

    handlers.get("SIGINT")?.("SIGINT");
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));

    expect(isApiDraining()).toBe(true);
    expect(closePostgresPoolFn).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      "Digentra Classroom API shutdown failed.",
      expect.any(Error)
    );
  });

  it("removes registered signal listeners when disposed", () => {
    resetApiLifecycleForTests();
    const { processTarget } = createProcessTarget();
    const dispose = registerGracefulShutdown(
      { close: vi.fn() },
      {
        closePostgresPoolFn: vi.fn(),
        exit: vi.fn(),
        logger: { error: vi.fn(), log: vi.fn() },
        processTarget
      }
    );

    dispose();

    expect(processTarget.off).toHaveBeenCalledWith("SIGTERM", expect.any(Function));
    expect(processTarget.off).toHaveBeenCalledWith("SIGINT", expect.any(Function));
  });

  it("exposes an explicit draining state for readiness handlers", () => {
    resetApiLifecycleForTests();

    expect(isApiDraining()).toBe(false);

    beginApiDraining();

    expect(isApiDraining()).toBe(true);
  });
});
