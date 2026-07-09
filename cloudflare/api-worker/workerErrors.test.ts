import { describe, expect, it } from "vitest";
import {
  WorkerAuthorizationError,
  WorkerIdempotencyAuthorizationError
} from "./workerErrors";

describe("Worker response errors", () => {
  it("preserves the bounded HTTP status and public error code contract", () => {
    const statuses = [400, 401, 403, 404, 409, 429, 503] as const;

    for (const status of statuses) {
      const error = new WorkerAuthorizationError(status, `status_${status}`);

      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe("WorkerAuthorizationError");
      expect(error.message).toBe(`status_${status}`);
      expect(error.status).toBe(status);
      expect(error.code).toBe(`status_${status}`);
    }
  });

  it("keeps in-flight idempotency locked responses distinct at HTTP 423", () => {
    const error = new WorkerIdempotencyAuthorizationError(
      "idempotency_key_processing"
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(WorkerAuthorizationError);
    expect(error.name).toBe("WorkerIdempotencyAuthorizationError");
    expect(error.message).toBe("idempotency_key_processing");
    expect(error.status).toBe(423);
    expect(error.code).toBe("idempotency_key_processing");
  });
});
