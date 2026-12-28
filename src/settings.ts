import { CATEGORIES, type Category } from './detector/rules';

export interface Settings {
  enabled: boolean;
  /** Categories the user turned off. New categories are therefore on by default. */
  disabledCategories: Category[];
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, disabledCategories: [] };

const KEY = 'settings';

function parse(stored: unknown): Settings {
  const value = (stored ?? {}) as Partial<Settings>;
  return {
    enabled: value.enabled !== false,
    disabledCategories: Array.isArray(value.disabledCategories)
      ? value.disabledCategories.filter((category) => category in CATEGORIES)
      : [],
  };
}

export async function loadSettings(): Promise<Settings> {
  return parse((await chrome.storage.local.get(KEY))[KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [KEY]: settings });
}

export function onSettingsChange(listener: (settings: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) listener(parse(changes[KEY].newValue));
  });
}
