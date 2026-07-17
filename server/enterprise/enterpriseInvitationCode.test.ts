import { describe, expect, it } from "vitest";
import {
  generateEnterpriseInvitationAcceptanceCode,
  invitationAcceptanceCodeHash,
  invitationAcceptanceCodeHashIsCanonical,
  invitationAcceptanceCodeMatches
} from "./enterpriseInvitationCode";

describe("enterprise invitation code authority", () => {
  it("generates a 128-bit uppercase hexadecimal credential", () => {
    const code = generateEnterpriseInvitationAcceptanceCode();

    expect(code).toMatch(/^[A-F0-9]{32}$/);
  });

  it("normalizes case and surrounding whitespace before hashing", () => {
    expect(invitationAcceptanceCodeHash(" abc123 ")).toBe(
      invitationAcceptanceCodeHash("ABC123")
    );
    expect(invitationAcceptanceCodeHash("ABC123")).toMatch(
      /^sha256:[a-f0-9]{64}$/
    );
  });

  it("matches both local raw authorities and persisted digest authorities", () => {
    const rawCode = "FFEEDDCCBBAA99887766554433221100";
    const digest = invitationAcceptanceCodeHash(
      "00112233445566778899AABBCCDDEEFF"
    );

    expect(invitationAcceptanceCodeMatches({
      providedCode: "00112233445566778899aabbccddeeff",
      storedAuthority: digest
    })).toBe(true);
    expect(invitationAcceptanceCodeMatches({
      providedCode: rawCode,
      storedAuthority: rawCode
    })).toBe(true);
  });

  it("rejects legacy low-entropy codes, wrong codes, and malformed digest lookalikes", () => {
    expect(invitationAcceptanceCodeMatches({
      providedCode: "0000AAAA",
      storedAuthority: "0000AAAA"
    })).toBe(false);
    expect(invitationAcceptanceCodeMatches({
      providedCode: "WRONG",
      storedAuthority: invitationAcceptanceCodeHash("CORRECT")
    })).toBe(false);
    expect(invitationAcceptanceCodeHashIsCanonical("sha256:not-a-digest")).toBe(false);
  });

  it("fails closed when an internal snapshot loses its invitation credential authority", () => {
    expect(invitationAcceptanceCodeMatches({
      providedCode: "00112233445566778899AABBCCDDEEFF",
      storedAuthority: undefined as never
    })).toBe(false);
  });
});
