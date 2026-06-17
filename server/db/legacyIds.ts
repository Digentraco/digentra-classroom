import { createHash } from "crypto";

function uuidFromHex(hex: string): string {
  const normalized = hex.slice(0, 32).padEnd(32, "0").split("");

  normalized[12] = "5";
  normalized[16] = ((parseInt(normalized[16], 16) & 0x3) | 0x8).toString(16);

  const value = normalized.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32)
  ].join("-");
}

export function legacyIdToUuid(scope: string, legacyId: string | undefined): string {
  const hash = createHash("sha256")
    .update(`digentra-classroom:${scope}:${legacyId || "missing"}`)
    .digest("hex");

  return uuidFromHex(hash);
}
