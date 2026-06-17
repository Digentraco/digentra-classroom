export interface EnterpriseApiErrorContext {
  code?: string;
  requestId?: string;
  status?: number;
  details?: unknown;
}

export class EnterpriseApiError extends Error {
  public readonly code?: string;
  public readonly requestId?: string;
  public readonly status?: number;
  public readonly details?: unknown;

  constructor(message: string, context: EnterpriseApiErrorContext = {}) {
    super(message);
    this.name = "EnterpriseApiError";
    Object.defineProperties(this, {
      code: {
        enumerable: false,
        value: context.code
      },
      requestId: {
        enumerable: false,
        value: context.requestId
      },
      status: {
        enumerable: false,
        value: context.status
      },
      details: {
        enumerable: false,
        value: context.details
      }
    });
  }
}
