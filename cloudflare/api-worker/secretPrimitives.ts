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

function workerAesGcmAlgorithm(input: {
  additionalData?: string;
  iv: Uint8Array<ArrayBuffer>;
}): AesGcmParams {
  return {
    ...(input.additionalData === undefined
      ? {}
      : { additionalData: new TextEncoder().encode(input.additionalData) }),
    iv: input.iv,
    name: "AES-GCM"
  };
}

export async function encryptWorkerSecret(input: {
  additionalData?: string;
  encryptionKey: string;
  secret: string;
}): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
  const key = await workerAesGcmKey(input.encryptionKey);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      workerAesGcmAlgorithm({
        additionalData: input.additionalData,
        iv
      }),
      key,
      new TextEncoder().encode(input.secret)
    )
  );

  return `v1:${bytesToBase64Url(iv)}:${bytesToBase64Url(ciphertext)}`;
}

export async function decryptWorkerSecret(input: {
  additionalData?: string;
  createInvalidSecretError?: InvalidSecretErrorFactory;
  encryptedSecret: string;
  encryptionKey: string;
}): Promise<string> {
  const invalidSecretError =
    input.createInvalidSecretError ?? (() => new Error("worker_secret_invalid"));
  const [version, iv, ciphertext, extra] = input.encryptedSecret.split(":");

  if (version !== "v1" || !iv || !ciphertext || extra !== undefined) {
    throw invalidSecretError();
  }

  try {
    const ivBytes = base64UrlToBytes(iv) as Uint8Array<ArrayBuffer>;
    const ciphertextBytes = base64UrlToBytes(ciphertext) as Uint8Array<ArrayBuffer>;

    if (
      ivBytes.length !== 12 ||
      ciphertextBytes.length <= 16 ||
      bytesToBase64Url(ivBytes) !== iv ||
      bytesToBase64Url(ciphertextBytes) !== ciphertext
    ) {
      throw invalidSecretError();
    }

    const plaintext = await crypto.subtle.decrypt(
      workerAesGcmAlgorithm({
        additionalData: input.additionalData,
        iv: ivBytes
      }),
      await workerAesGcmKey(input.encryptionKey),
      ciphertextBytes
    );

    return new TextDecoder().decode(plaintext);
  } catch {
    throw invalidSecretError();
  }
}
