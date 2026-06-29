import AsyncStorage from "@react-native-async-storage/async-storage";
import { IS_ENTERPRISE_PRODUCTION_BUILD } from "@/config/appConfig";
import { GeneratedResource } from "@/features/resource-generation/types";

export const RESOURCE_HISTORY_STORAGE_KEY = "digentra-classroom:history";
const HISTORY_KEY = RESOURCE_HISTORY_STORAGE_KEY;

export function plaintextResourceHistoryStorageEnabled(): boolean {
  return !IS_ENTERPRISE_PRODUCTION_BUILD;
}

async function purgePlaintextResourceHistory(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_KEY);
}

export async function loadResourceHistory(): Promise<GeneratedResource[]> {
  if (!plaintextResourceHistoryStorageEnabled()) {
    await purgePlaintextResourceHistory();
    return [];
  }

  const raw = await AsyncStorage.getItem(HISTORY_KEY);
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as GeneratedResource[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveResourceHistory(
  resources: GeneratedResource[]
): Promise<void> {
  if (!plaintextResourceHistoryStorageEnabled()) {
    await purgePlaintextResourceHistory();
    return;
  }

  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(resources));
}

export async function upsertResource(
  resource: GeneratedResource
): Promise<GeneratedResource[]> {
  if (!plaintextResourceHistoryStorageEnabled()) {
    await purgePlaintextResourceHistory();
    return [resource].slice(0, 50);
  }

  const existing = await loadResourceHistory();
  const next = [
    resource,
    ...existing.filter((item) => item.id !== resource.id)
  ].slice(0, 50);
  await saveResourceHistory(next);
  return next;
}

export async function clearResourceHistory(): Promise<void> {
  await purgePlaintextResourceHistory();
}
