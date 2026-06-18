import AsyncStorage from "@react-native-async-storage/async-storage";
import type { EnterpriseSnapshot, TenantAccount } from "./types";

export interface EnterpriseTenantAccountSelection {
  tenantId: string;
  tenantName: string;
  primaryDomain: string;
  selectedAt: string;
  source: "callback" | "operator" | "snapshot";
}

export const enterpriseTenantAccountStorageKey = "digentra.enterprise.tenantAccount.v1";

let runtimeTenantAccountSelection: EnterpriseTenantAccountSelection | undefined;

function safeStorageValue(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function isTenantId(value: string) {
  return /^[A-Za-z0-9_-]{3,96}$/.test(value);
}

function hasWebStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

function readWebTenantAccountSelection() {
  if (!hasWebStorage()) {
    return undefined;
  }

  try {
    return normalizeEnterpriseTenantAccountSelection(
      JSON.parse(window.localStorage.getItem(enterpriseTenantAccountStorageKey) ?? "null")
    );
  } catch {
    return undefined;
  }
}

function persistWebTenantAccountSelection(selection: EnterpriseTenantAccountSelection | undefined) {
  if (!hasWebStorage()) {
    return;
  }

  try {
    if (selection) {
      window.localStorage.setItem(enterpriseTenantAccountStorageKey, JSON.stringify(selection));
    } else {
      window.localStorage.removeItem(enterpriseTenantAccountStorageKey);
    }
  } catch {
    // Storage can be unavailable in private or native runtimes; in-memory selection still works.
  }
}

export function normalizeEnterpriseTenantAccountSelection(
  value: unknown
): EnterpriseTenantAccountSelection | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const tenantId = safeStorageValue(record.tenantId, 96);

  if (!isTenantId(tenantId)) {
    return undefined;
  }

  const tenantName = safeStorageValue(record.tenantName, 120) || tenantId;
  const primaryDomain = safeStorageValue(record.primaryDomain, 120);
  const selectedAt = safeStorageValue(record.selectedAt, 40);
  const selectedTimestamp = selectedAt ? new Date(selectedAt) : undefined;
  const source = record.source === "callback" || record.source === "operator"
    ? record.source
    : "snapshot";

  return {
    tenantId,
    tenantName,
    primaryDomain,
    selectedAt:
      selectedTimestamp && !Number.isNaN(selectedTimestamp.getTime())
        ? selectedTimestamp.toISOString()
        : new Date().toISOString(),
    source
  };
}

export function tenantAccountSelectionFromTenant(
  tenant: Pick<TenantAccount, "id" | "name" | "primaryDomain">,
  source: EnterpriseTenantAccountSelection["source"] = "snapshot"
): EnterpriseTenantAccountSelection {
  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    primaryDomain: tenant.primaryDomain,
    selectedAt: new Date().toISOString(),
    source
  };
}

export function tenantAccountSelectionFromSnapshot(
  snapshot: EnterpriseSnapshot,
  source: EnterpriseTenantAccountSelection["source"] = "snapshot"
): EnterpriseTenantAccountSelection {
  return tenantAccountSelectionFromTenant(snapshot.tenant, source);
}

export function getRuntimeEnterpriseTenantAccountSelection() {
  runtimeTenantAccountSelection ??= readWebTenantAccountSelection();
  return runtimeTenantAccountSelection;
}

export function getRuntimeEnterpriseTenantId(fallbackTenantId: string) {
  return getRuntimeEnterpriseTenantAccountSelection()?.tenantId || fallbackTenantId;
}

export async function restoreRuntimeEnterpriseTenantAccountSelection() {
  const webSelection = readWebTenantAccountSelection();

  if (webSelection) {
    runtimeTenantAccountSelection = webSelection;
    return webSelection;
  }

  try {
    const nativeSelection = normalizeEnterpriseTenantAccountSelection(
      JSON.parse((await AsyncStorage.getItem(enterpriseTenantAccountStorageKey)) ?? "null")
    );
    runtimeTenantAccountSelection = nativeSelection;
    return nativeSelection;
  } catch {
    return runtimeTenantAccountSelection;
  }
}

export async function persistRuntimeEnterpriseTenantAccountSelection(value: unknown) {
  const selection = normalizeEnterpriseTenantAccountSelection(value);

  if (!selection) {
    return undefined;
  }

  runtimeTenantAccountSelection = selection;
  persistWebTenantAccountSelection(selection);

  try {
    await AsyncStorage.setItem(enterpriseTenantAccountStorageKey, JSON.stringify(selection));
  } catch {
    // Native persistence is best effort; the runtime header still uses the in-memory selection.
  }

  return selection;
}

export async function clearRuntimeEnterpriseTenantAccountSelection() {
  runtimeTenantAccountSelection = undefined;
  persistWebTenantAccountSelection(undefined);

  try {
    await AsyncStorage.removeItem(enterpriseTenantAccountStorageKey);
  } catch {
    // Best-effort cleanup only.
  }
}
