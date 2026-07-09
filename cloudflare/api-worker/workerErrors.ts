export type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;

export class WorkerAuthorizationError extends Error {
  constructor(
    public readonly status: WorkerAuthorizationStatus,
    public readonly code: string
  ) {
    super(code);
    this.name = "WorkerAuthorizationError";
  }
}

export class WorkerIdempotencyAuthorizationError extends Error {
  public readonly status = 423 as const;

  constructor(public readonly code: string) {
    super(code);
    this.name = "WorkerIdempotencyAuthorizationError";
  }
}
