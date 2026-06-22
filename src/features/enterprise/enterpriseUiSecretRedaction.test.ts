import { describe, expect, it } from "vitest";
import { redactEnterpriseUiSensitiveText } from "./enterpriseUiSecretRedaction";

describe("enterprise UI secret redaction", () => {
  it("redacts provider and supply-chain credential tokens before AI operations text can render", () => {
    const googleApiKey = "AIzaSyD9ExampleProviderCredential000000";
    const githubPat = "github_pat_1234567890abcdef_1234567890abcdef1234567890";
    const awsAccessKey = "AKIA1234567890ABCDEF";
    const unsafeText = [
      `GEMINI_API_KEY=${googleApiKey}`,
      "FAL_KEY=fal-provider-secret",
      `github_pat=${githubPat}`,
      `awsAccessKeyId=${awsAccessKey}`,
      "Bearer raw-provider-token",
      "postgres://digentra:secret@db.example/digentra"
    ].join(" ");

    const redacted = redactEnterpriseUiSensitiveText(unsafeText);

    for (const unsafe of [
      googleApiKey,
      "fal-provider-secret",
      githubPat,
      awsAccessKey,
      "raw-provider-token",
      "postgres://digentra:secret@db.example/digentra"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }

    expect(redacted).toContain("GEMINI_API_KEY=[redacted-secret]");
    expect(redacted).toContain("FAL_KEY=[redacted-secret]");
    expect(redacted).toContain("Bearer [redacted-token]");
    expect(redacted).toContain("[redacted-database-url]");
  });
});
