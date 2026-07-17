import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  assertChildProcessRunning,
  childProcessLifecycleState,
  signalChildProcessTree,
  stopChildProcessTree,
  waitForChildProcessUrl
} from "../../scripts/e2e/enterprise-child-process-lifecycle.mjs";

class FakeChildProcess extends EventEmitter {
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  pid = 4242;
  kill = vi.fn(() => true);
}

describe("enterprise E2E child-process lifecycle", () => {
  it("classifies signal termination as stopped and preserves the signal in diagnostics", () => {
    const child = new FakeChildProcess();
    child.signalCode = "SIGSEGV";

    expect(childProcessLifecycleState(child)).toEqual({
      exitCode: null,
      running: false,
      signalCode: "SIGSEGV"
    });
    expect(() => assertChildProcessRunning(child, "Expo web server"))
      .toThrow("Expo web server exited early with signal SIGSEGV.");
  });

  it("fails URL readiness immediately when the child already exited by signal", async () => {
    const child = new FakeChildProcess();
    child.signalCode = "SIGTERM";
    const fetchImpl = vi.fn();

    await expect(
      waitForChildProcessUrl("http://127.0.0.1:4242/ready", child, {
        fetchImpl,
        pollIntervalMs: 0,
        timeoutMs: 90_000
      })
    ).rejects.toThrow("Web server exited early with signal SIGTERM.");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rechecks liveness after a transient refusal instead of retrying a dead server", async () => {
    const child = new FakeChildProcess();
    const fetchImpl = vi.fn().mockRejectedValue(new Error("ERR_CONNECTION_REFUSED"));
    const sleep = vi.fn(async () => {
      child.signalCode = "SIGSEGV";
    });

    await expect(
      waitForChildProcessUrl("http://127.0.0.1:4242/ready", child, {
        fetchImpl,
        pollIntervalMs: 1,
        sleep,
        timeoutMs: 90_000
      })
    ).rejects.toThrow("Web server exited early with signal SIGSEGV.");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("bounds a never-settling readiness fetch with an abortable per-attempt deadline", async () => {
    const child = new FakeChildProcess();
    let observedSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) => {
        observedSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      }
    ) as unknown as typeof fetch;

    await expect(
      waitForChildProcessUrl("http://127.0.0.1:4242/ready", child, {
        fetchAttemptTimeoutMs: 5,
        fetchImpl,
        pollIntervalMs: 0,
        timeoutMs: 15
      })
    ).rejects.toThrow("Web server did not become ready");
    expect(observedSignal?.aborted).toBe(true);
    expect(fetchImpl).toHaveBeenCalled();
  });

  it("signals the full POSIX process group and the full Windows process tree", () => {
    const posixChild = new FakeChildProcess();
    const killProcessGroup = vi.fn();

    signalChildProcessTree(posixChild, "SIGINT", {
      killProcessGroup,
      platform: "darwin"
    });

    expect(killProcessGroup).toHaveBeenCalledWith(-4242, "SIGINT");
    expect(posixChild.kill).not.toHaveBeenCalled();

    const windowsChild = new FakeChildProcess();
    const killWindowsProcessTree = vi.fn(() => true);
    signalChildProcessTree(windowsChild, "SIGINT", {
      killProcessGroup,
      killWindowsProcessTree,
      platform: "win32"
    });

    expect(killWindowsProcessTree).toHaveBeenCalledWith(4242, "SIGINT");
    expect(windowsChild.kill).not.toHaveBeenCalled();
  });

  it("does not report cleanup success before a SIGKILLed child actually exits", async () => {
    const child = new FakeChildProcess();
    const killProcessGroup = vi.fn();

    await expect(
      stopChildProcessTree(child, {
        graceMs: 1,
        killProcessGroup,
        platform: "darwin",
        postKillExitMs: 5
      })
    ).rejects.toThrow("Web server did not exit after SIGKILL.");
    expect(killProcessGroup).toHaveBeenNthCalledWith(1, -4242, "SIGINT");
    expect(killProcessGroup).toHaveBeenNthCalledWith(2, -4242, "SIGKILL");
  });

  it("waits for the terminal exit event after escalating to SIGKILL", async () => {
    const child = new FakeChildProcess();
    const killProcessGroup = vi.fn((_pid: number, signal?: string | number) => {
      if (signal === "SIGKILL") {
        queueMicrotask(() => {
          child.signalCode = "SIGKILL";
          child.emit("exit", null, "SIGKILL");
        });
      }
      return true as const;
    });

    await expect(
      stopChildProcessTree(child, {
        graceMs: 1,
        killProcessGroup,
        platform: "darwin",
        postKillExitMs: 50
      })
    ).resolves.toBeUndefined();
    expect(killProcessGroup).toHaveBeenCalledTimes(2);
  });

  it("does not signal a child that has already terminated by signal", async () => {
    const child = new FakeChildProcess();
    child.signalCode = "SIGSEGV";
    const killProcessGroup = vi.fn();

    await stopChildProcessTree(child, {
      graceMs: 1,
      killProcessGroup,
      platform: "darwin"
    });

    expect(killProcessGroup).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });
});
