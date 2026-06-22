import { redactEnterpriseKnownCredentialText } from "./enterpriseSecretTextRedaction";

const uiRedactedSecret = "[redacted-secret]";

export function redactEnterpriseUiSensitiveText(value?: string): string {
  if (!value) {
    return "";
  }

  return redactEnterpriseKnownCredentialText(value, uiRedactedSecret)
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{10,}\b/g, "[redacted-api-key]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [redacted-token]")
    .replace(/\b(?:postgres(?:ql)?|mysql|mongodb):\/\/[^\s]+/gi, "[redacted-database-url]")
    .replace(/\b(api[_-]?key|token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}
