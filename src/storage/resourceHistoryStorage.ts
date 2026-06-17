import AsyncStorage from "@react-native-async-storage/async-storage";
import { GeneratedResource } from "@/features/resource-generation/types";

const HISTORY_KEY = "digentra-classroom:history";

export async function loadResourceHistory(): Promise<GeneratedResource[]> {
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
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(resources));
}

export async function upsertResource(
  resource: GeneratedResource
): Promise<GeneratedResource[]> {
  const existing = await loadResourceHistory();
  const next = [
    resource,
    ...existing.filter((item) => item.id !== resource.id)
  ].slice(0, 50);
  await saveResourceHistory(next);
  return next;
}

export async function clearResourceHistory(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_KEY);
}

