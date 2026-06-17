import AsyncStorage from "@react-native-async-storage/async-storage";
import { defaultResourceInput } from "@/features/resource-generation/options";
import { ColorMode, Subject } from "@/features/resource-generation/types";

const SETTINGS_KEY = "digentra-classroom:settings";

export interface AppSettings {
  defaultGradeLevel: string;
  defaultSubject: Subject;
  defaultColorMode: ColorMode;
  defaultAnswerKey: boolean;
}

export const defaultSettings: AppSettings = {
  defaultGradeLevel: defaultResourceInput.gradeLevel,
  defaultSubject: defaultResourceInput.subject,
  defaultColorMode: defaultResourceInput.colorMode,
  defaultAnswerKey: defaultResourceInput.includeAnswerKey
};

export async function loadSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    return defaultSettings;
  }

  try {
    return { ...defaultSettings, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return defaultSettings;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

