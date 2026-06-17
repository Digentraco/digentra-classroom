export class EnterpriseApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnterpriseApiError";
  }
}
