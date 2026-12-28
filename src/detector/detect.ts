import { RULES, type Category } from './rules';

export interface Finding {
  category: Category;
  label: string;
  placeholder: string;
  value: string;
  start: number;
  end: number;
}

/** How much text on each side of a value a rule may look at. */
const CONTEXT_LENGTH = 40;

/** Our own output, e.g. [API_KEY_1], in case masked text is pasted again. */
const MASKED = /^\[[A-Z_]+_\d+\]/;

/** Finds sensitive values. Results are sorted by position and never overlap. */
export function detect(text: string, isEnabled: (category: Category) => boolean = () => true): Finding[] {
  const candidates: Finding[] = [];

  for (const { category, label, placeholder, pattern, validate } of RULES) {
    if (!isEnabled(category)) continue;
    for (const match of text.matchAll(pattern)) {
      const range = Object.values(match.indices?.groups ?? {}).find(Boolean) ?? match.indices![0]!;
      const [start, end] = range;
      const value = text.slice(start, end);
      const context = {
        before: text.slice(Math.max(0, start - CONTEXT_LENGTH), start),
        after: text.slice(end, end + CONTEXT_LENGTH),
      };
      if (MASKED.test(value) || (validate && !validate(value, context))) continue;
      candidates.push({ category, label, placeholder, value, start, end });
    }
  }

  return removeOverlaps(candidates);
}

/** `candidates` must be in rule order, because the earlier rule wins. */
function removeOverlaps(candidates: Finding[]): Finding[] {
  const ranked = candidates
    .map((finding, rank) => ({ finding, rank }))
    .sort((a, b) => a.finding.start - b.finding.start || a.rank - b.rank);

  const kept: typeof ranked = [];
  for (const item of ranked) {
    let blocked = false;
    while (kept.length > 0 && kept.at(-1)!.finding.end > item.finding.start) {
      if (kept.at(-1)!.rank < item.rank) {
        blocked = true;
        break;
      }
      kept.pop();
    }
    if (!blocked) kept.push(item);
  }
  return kept.map(({ finding }) => finding);
}

/**
 * Replaces findings with numbered placeholders.
 *
 * One Masker is kept per page, so the same email is [EMAIL_1] in every paste
 * and a different email never reuses that name. Values stay in memory only.
 */
export class Masker {
  private readonly names = new Map<string, string>();
  private readonly counts = new Map<string, number>();

  mask(text: string, findings: Finding[]): string {
    let result = '';
    let position = 0;
    for (const finding of findings) {
      result += text.slice(position, finding.start) + this.nameFor(finding);
      position = finding.end;
    }
    return result + text.slice(position);
  }

  nameFor({ placeholder, value }: Finding): string {
    const key = `${placeholder}:${value}`;
    const existing = this.names.get(key);
    if (existing) return existing;

    const count = (this.counts.get(placeholder) ?? 0) + 1;
    const name = `[${placeholder}_${count}]`;
    this.counts.set(placeholder, count);
    this.names.set(key, name);
    return name;
  }
}
