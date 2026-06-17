export interface EnterpriseDemoSessionRequestBody {
  userId: string;
  deviceName: string;
}

export function buildEnterpriseDemoSessionRequestBody(
  body: EnterpriseDemoSessionRequestBody
): EnterpriseDemoSessionRequestBody {
  return {
    userId: body.userId,
    deviceName: body.deviceName
  };
}
