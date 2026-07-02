import {
  base64UrlToBytes,
  bytesToBase64Url
} from "./cryptoPrimitives";

type SecretErrorFactory = (code: string) => Error;

type InvalidSecretErrorFactory = () => Error;

function defaultSecretErrorFactory(code: string): Error {
  return new Error(code);
}

export function requiredWorkerSecretEnv(
  value: string | undefined,
  name: string,
  createError: SecretErrorFactory = defaultSecretErrorFactory
): string {
  const secret = value?.trim();

  if (!secret || secret.length < 32) {
    throw createError(`${name.toLowerCase()}_required`);
  }

  return secret;
}

async function workerAesGcmKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));

  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["decrypt", "encrypt"]);
}

export async function encryptWorkerSecret(input: {
  encryptionKey: string;
  secret: string;
}): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await workerAesGcmKey(input.encryptionKey);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        iv,
        name: "AES-GCM"
      },
      key,
      new TextEncoder().encode(input.secret)
    )
  );

  return `v1:${bytesToBase64Url(iv)}:${bytesToBase64Url(ciphertext)}`;
}

export async function decryptWorkerSecret(input: {
  createInvalidSecretError?: InvalidSecretErrorFactory;
  encryptedSecret: string;
  encryptionKey: string;
}): Promise<string> {
  const invalidSecretError =
    input.createInvalidSecretError ?? (() => new Error("worker_secret_invalid"));
  const [version, iv, ciphertext] = input.encryptedSecret.split(":");

  if (version !== "v1" || !iv || !ciphertext) {
    throw invalidSecretError();
  }

  try {
    const ivBytes = base64UrlToBytes(iv) as Uint8Array<ArrayBuffer>;
    const ciphertextBytes = base64UrlToBytes(ciphertext) as Uint8Array<ArrayBuffer>;
    const plaintext = await crypto.subtle.decrypt(
      {
        iv: ivBytes,
        name: "AES-GCM"
      },
      await workerAesGcmKey(input.encryptionKey),
      ciphertextBytes
    );

    return new TextDecoder().decode(plaintext);
  } catch {
    throw invalidSecretError();
  }
}
