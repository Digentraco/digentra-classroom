import { workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerRetryIdpDirectoryEventInput = {
  eventId: string;
};

export function retryIdpDirectoryEventInputFromEventIdParam(
  eventIdParam: string
): WorkerRetryIdpDirectoryEventInput {
  const eventId = eventIdParam.trim();

  if (
    !workerPathParamPattern.test(eventId) ||
    !eventId.startsWith("idp_event_")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return { eventId };
}
