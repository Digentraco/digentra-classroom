import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countEnterpriseAuthResponseProjections } from "../../scripts/verify/enterprise-web-session-cookie-contract.mjs";

describe("enterprise web session cookie contract", () => {
  it("counts every approved browser-session projection and rejects a removed route projection", async () => {
    const identityRoutes = await fs.readFile(
      path.join(process.cwd(), "server/api/enterpriseIdentityAccessRoutes.ts"),
      "utf8"
    );

    expect(countEnterpriseAuthResponseProjections(identityRoutes)).toBe(3);

    const missingInvitationAcceptanceProjection = identityRoutes.replace(
      "auth: enterpriseAuthResponseForClient(request, response, result.auth)",
      "auth: unsafeEnterpriseAuthResponseForClient(request, response, result.auth)"
    );

    expect(countEnterpriseAuthResponseProjections(missingInvitationAcceptanceProjection)).toBe(2);
  });
});
