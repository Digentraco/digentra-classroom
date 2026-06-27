import { promises as fs } from "fs";
import path from "path";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { stateFilePath as defaultStateFilePath } from "./enterpriseRepositoryKernel";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";
import { withFileLock } from "./stateFileLock";

export type EnterprisePostgresMirrorScope =
  | "generated_resource"
  | "governance"
  | "identity"
  | "learning"
  | "operational"
  | "tenant_admin";

interface EnterprisePostgresMirrorFailure {
  errorMessage: string;
  failedAt: string;
  scope: EnterprisePostgresMirrorScope;
  tenantId?: string;
}

interface EnterprisePostgresMirrorFailureFile {
  failures: Partial<Record<EnterprisePostgresMirrorScope, EnterprisePostgresMirrorFailure>>;
  version: 1;
}

interface EnterprisePostgresMirrorFailureOptions {
  stateFilePath?: string;
}

interface EnterprisePostgresMirrorFailureInput extends EnterprisePostgresMirrorFailureOptions {
  error: unknown;
  scope: EnterprisePostgresMirrorScope;
  snapshot?: EnterpriseSnapshot;
}

const markerVersion = 1;

export function enterprisePostgresMirrorFailurePath(
  stateFilePath = defaultStateFilePath
): string {
  return `${stateFilePath}.postgres-mirror-failures.json`;
}

function emptyFailureFile(): EnterprisePostgresMirrorFailureFile {
  return {
    failures: {},
    version: markerVersion
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Unknown PostgreSQL mirror failure.";
}

async function readFailureFile(
  markerPath: string
): Promise<EnterprisePostgresMirrorFailureFile> {
  try {
    const raw = await fs.readFile(markerPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<EnterprisePostgresMirrorFailureFile>;

    if (parsed.version !== markerVersion || !parsed.failures || typeof parsed.failures !== "object") {
      return emptyFailureFile();
    }

    return {
      failures: parsed.failures,
      version: markerVersion
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyFailureFile();
    }

    throw error;
  }
}

async function writeFailureFile(
  markerPath: string,
  marker: EnterprisePostgresMirrorFailureFile
): Promise<void> {
  await fs.mkdir(path.dirname(markerPath), { recursive: true });

  const tmpPath = `${markerPath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, `${JSON.stringify(marker, null, 2)}\n`, "utf8");
  await fs.rename(tmpPath, markerPath);
}

async function updateFailureFile(
  markerPath: string,
  mutate: (marker: EnterprisePostgresMirrorFailureFile) => void
): Promise<void> {
  await withFileLock(markerPath, async () => {
    const marker = await readFailureFile(markerPath);
    mutate(marker);

    if (Object.keys(marker.failures).length === 0) {
      await fs.unlink(markerPath).catch((error) => {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      });
      return;
    }

    await writeFailureFile(markerPath, marker);
  });
}

export async function recordEnterprisePostgresMirrorFailure(
  input: EnterprisePostgresMirrorFailureInput
): Promise<void> {
  const markerPath = enterprisePostgresMirrorFailurePath(input.stateFilePath);

  await updateFailureFile(markerPath, (marker) => {
    marker.failures[input.scope] = {
      errorMessage: errorMessage(input.error),
      failedAt: new Date().toISOString(),
      scope: input.scope,
      tenantId: input.snapshot?.tenant.id
    };
  });
}

export async function clearEnterprisePostgresMirrorFailure(
  scope: EnterprisePostgresMirrorScope,
  options: EnterprisePostgresMirrorFailureOptions = {}
): Promise<void> {
  await clearEnterprisePostgresMirrorFailures([scope], options);
}

export async function clearEnterprisePostgresMirrorFailures(
  scopes: EnterprisePostgresMirrorScope[],
  options: EnterprisePostgresMirrorFailureOptions = {}
): Promise<void> {
  const markerPath = enterprisePostgresMirrorFailurePath(options.stateFilePath);

  await updateFailureFile(markerPath, (marker) => {
    for (const scope of scopes) {
      delete marker.failures[scope];
    }
  });
}

export async function assertNoEnterprisePostgresMirrorFailures(
  options: EnterprisePostgresMirrorFailureOptions = {}
): Promise<void> {
  if (!shouldUsePostgresEnterpriseState()) {
    return;
  }

  const marker = await readFailureFile(
    enterprisePostgresMirrorFailurePath(options.stateFilePath)
  );
  const failures = Object.values(marker.failures).filter(Boolean);

  if (!failures.length) {
    return;
  }

  throw new EnterpriseRepositoryError(
    503,
    `PostgreSQL mirror divergence is pending for ${failures
      .map((failure) => failure.scope)
      .sort()
      .join(", ")}. Reconcile before serving enterprise read models.`
  );
}

export async function withEnterprisePostgresMirrorDivergenceGuard<T>(
  input: {
    operation: () => Promise<T>;
    scope: EnterprisePostgresMirrorScope;
    snapshot?: EnterpriseSnapshot;
  }
): Promise<T> {
  try {
    const result = await input.operation();
    await clearEnterprisePostgresMirrorFailure(input.scope);
    return result;
  } catch (error) {
    await recordEnterprisePostgresMirrorFailure({
      error,
      scope: input.scope,
      snapshot: input.snapshot
    });
    throw error;
  }
}
