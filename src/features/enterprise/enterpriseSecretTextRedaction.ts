const enterpriseKnownCredentialTokenPatterns = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bghp_[A-Za-z0-9]{36}\b/g,
  /\bgithub_pat_[A-Za-z0-9]{16,}_[A-Za-z0-9_]{20,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g
];

const enterpriseKnownCredentialAssignmentPattern =
  /\b((?:GEMINI_API_KEY|GOOGLE_GENERATIVE_AI_API_KEY|OPENAI_API_KEY|FAL_KEY|GITHUB_TOKEN|GITHUB_PAT|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY)\b\s*[:=]\s*)([^&\s,;]+)/gi;

const enterpriseKnownCredentialUrlEncodedAssignmentPattern =
  /(^|[^A-Za-z0-9_]|%3f|%26)((?:GEMINI_API_KEY|GOOGLE_GENERATIVE_AI_API_KEY|OPENAI_API_KEY|FAL_KEY|GITHUB_TOKEN|GITHUB_PAT|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY)\b\s*%3d\s*)([^\s,;#]+)/gi;

export function redactEnterpriseKnownCredentialText(
  value: string,
  redactedValue: string
): string {
  let redacted = value
    .replace(enterpriseKnownCredentialAssignmentPattern, `$1${redactedValue}`)
    .replace(
      enterpriseKnownCredentialUrlEncodedAssignmentPattern,
      (_match, prefix: string, field: string) => `${prefix}${field}${redactedValue}`
    );

  for (const pattern of enterpriseKnownCredentialTokenPatterns) {
    redacted = redacted.replace(pattern, redactedValue);
  }

  return redacted;
}
