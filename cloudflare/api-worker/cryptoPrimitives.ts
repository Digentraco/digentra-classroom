export function canonicalOperationalRecordPayload(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalOperationalRecordPayload).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalOperationalRecordPayload(record[key])}`)
      .join(",")}}`;
  }

  return value === undefined ? "null" : JSON.stringify(value);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function operationalRecordPayloadDigest(value: unknown): Promise<string> {
  return sha256Hex(canonicalOperationalRecordPayload(value));
}

export async function timingSafeTokenMatch(
  provided: string | undefined,
  expected: string | undefined
): Promise<boolean> {
  if (!provided || !expected) {
    return false;
  }

  const encoder = new TextEncoder();
  const providedDigest = encoder.encode(await sha256Hex(provided));
  const expectedDigest = encoder.encode(await sha256Hex(expected));
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?(
      left: ArrayBuffer | ArrayBufferView,
      right: ArrayBuffer | ArrayBufferView
    ): boolean;
  };

  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(providedDigest, expectedDigest);
  }

  let diff = providedDigest.length ^ expectedDigest.length;

  for (let index = 0; index < Math.max(providedDigest.length, expectedDigest.length); index += 1) {
    diff |= (providedDigest[index] ?? 0) ^ (expectedDigest[index] ?? 0);
  }

  return diff === 0;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export function base64UrlJsonPayload(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value))) as unknown;
}
