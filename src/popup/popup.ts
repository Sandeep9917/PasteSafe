import { CATEGORIES, type Category } from '../detector/rules';
import { loadSettings, saveSettings } from '../settings';

const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
const categories = document.querySelector<HTMLFieldSetElement>('#categories')!;

async function init(): Promise<void> {
  const settings = await loadSettings();
  enabled.checked = settings.enabled;

  for (const [category, name] of Object.entries(CATEGORIES)) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = category;
    input.checked = !settings.disabledCategories.includes(category as Category);
    label.append(name, input);
    categories.append(label);
  }
  categories.disabled = !enabled.checked;
  document.addEventListener('change', () => void save());
}

async function save(): Promise<void> {
  categories.disabled = !enabled.checked;
  const unchecked = categories.querySelectorAll<HTMLInputElement>('input:not(:checked)');
  await saveSettings({
    enabled: enabled.checked,
    disabledCategories: [...unchecked].map((input) => input.value as Category),
  });
}

void init();
