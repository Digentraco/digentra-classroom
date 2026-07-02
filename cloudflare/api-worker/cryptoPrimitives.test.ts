import { describe, expect, it } from "vitest";
import {
  base64UrlJsonPayload,
  base64UrlToBytes,
  bytesToBase64Url,
  canonicalOperationalRecordPayload,
  operationalRecordPayloadDigest,
  sha256Hex,
  timingSafeTokenMatch
} from "./cryptoPrimitives";

describe("Worker crypto primitives", () => {
  it("creates deterministic SHA-256 hex digests", async () => {
    await expect(sha256Hex("digentra-classroom")).resolves.toBe(
      "71f63e96080f5873512073317d5cc13ad870b9a6196721bed64e146f47bd8d26"
    );
  });

  it("canonicalizes operational record payloads with stable key ordering", async () => {
    const payload = {
      z: undefined,
      a: [
        true,
        undefined,
        {
          y: null,
          x: "value"
        }
      ],
      b: 2
    };

    const canonical = canonicalOperationalRecordPayload(payload);

    expect(canonical).toBe('{"a":[true,null,{"x":"value","y":null}],"b":2,"z":null}');
    await expect(operationalRecordPayloadDigest(payload)).resolves.toBe(await sha256Hex(canonical));
  });

  it("compares tokens through digest-based constant-work equality", async () => {
    await expect(timingSafeTokenMatch("secret-token", "secret-token")).resolves.toBe(true);
    await expect(timingSafeTokenMatch("secret-token", "other-token")).resolves.toBe(false);
    await expect(timingSafeTokenMatch(undefined, "secret-token")).resolves.toBe(false);
    await expect(timingSafeTokenMatch("secret-token", undefined)).resolves.toBe(false);
  });

  it("round-trips base64url byte encodings without padding", () => {
    const bytes = new Uint8Array([251, 255, 0, 1, 2, 3]);
    const encoded = bytesToBase64Url(bytes);

    expect(encoded).not.toContain("+");
    expect(encoded).not.toContain("/");
    expect(encoded).not.toContain("=");
    expect([...base64UrlToBytes(encoded)]).toEqual([...bytes]);
  });

  it("decodes base64url JSON payloads for JWT and session envelopes", () => {
    const encoded = bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" }))
    );

    expect(base64UrlJsonPayload(encoded)).toEqual({ alg: "RS256", typ: "JWT" });
  });
});
