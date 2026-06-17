export type EnterpriseStateBackend = "file" | "postgres";

export function resolveEnterpriseStateBackend(
  value = process.env.ENTERPRISE_STATE_BACKEND
): EnterpriseStateBackend {
  const backend = value?.trim().toLowerCase() || "file";

  if (backend === "file" || backend === "postgres") {
    return backend;
  }

  throw new Error(
    "ENTERPRISE_STATE_BACKEND must be either \"file\" or \"postgres\"."
  );
}

export function shouldUsePostgresEnterpriseState(): boolean {
  return resolveEnterpriseStateBackend() === "postgres";
}
