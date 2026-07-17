export function writeCloudflareApiWorkerSecretsFile(input: {
  env: Record<string, string | undefined>;
  targetPath: string;
}): Promise<void>;
