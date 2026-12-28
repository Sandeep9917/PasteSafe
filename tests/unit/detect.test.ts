import { describe, expect, it } from 'vitest';
import { detect, Masker } from '../../src/detector/detect';
import { isLuhnValid, isVerhoeffValid } from '../../src/detector/validators';
import { FAKE, SAMPLES } from '../samples';

const values = (text: string) => detect(text).map((finding) => finding.value);
const mask = (text: string, masker = new Masker()) => masker.mask(text, detect(text));

/** Listed in the README. If one starts passing, move it out of this list. */
const KNOWN_FAILURES = new Set([
  'password: correct horse battery staple',
  'use mangotree as the password',
  'tracking 234567890124',
  'shipment 9876543210 is late',
]);

describe('samples', () => {
  it.each(SAMPLES.filter(({ text }) => !KNOWN_FAILURES.has(text)))('$text', ({ text, expected }) => {
    expect(values(text)).toEqual(expected);
  });

  it.each(SAMPLES.filter(({ text }) => KNOWN_FAILURES.has(text)))('known failure: $text', ({ text, expected }) => {
    expect(values(text)).not.toEqual(expected);
  });
});

describe('checksums', () => {
  it('rejects any single wrong digit', () => {
    for (const [digits, isValid] of [['234567890124', isVerhoeffValid], ['4111111111111111', isLuhnValid]] as const) {
      expect(isValid(digits)).toBe(true);
      for (let i = 0; i < digits.length; i++) {
        const wrong = digits.slice(0, i) + ((Number(digits[i]) + 1) % 10) + digits.slice(i + 1);
        expect(isValid(wrong)).toBe(false);
      }
    }
  });
});

describe('detect', () => {
  it('reports a value once when two rules match it', () => {
    expect(detect(`api_key="${FAKE.openai}"`).map((finding) => finding.label)).toEqual(['AI provider key']);
  });

  it('skips categories that are turned off', () => {
    const findings = detect('a@acme.in ABCPK1234L', (category) => category !== 'email');
    expect(findings.map((finding) => finding.category)).toEqual(['pan']);
  });

  it('masks a private key that was cut off before its end line', () => {
    const cutOff = FAKE.privateKey.slice(0, 120);
    expect(mask(cutOff)).toBe('[PRIVATE_KEY_1]');
  });

  it.each([
    ['one long word', 'a'.repeat(1_000_000)],
    ['digits', '4'.repeat(1_000_000)],
    ['dotted words', 'a.'.repeat(500_000)],
    ['spaces', ' '.repeat(1_000_000)],
    ['unfinished keys', `${FAKE.privateKey.slice(0, 32)}\n`.repeat(20_000)],
    ['keywords', 'password: '.repeat(100_000)],
    ['sentences', 'the password for is '.repeat(50_000)],
    ['phone numbers', '9876543210, '.repeat(80_000)],
    ['emails', 'user@acme.in '.repeat(50_000)],
  ])('stays fast on large text: %s', (_name, text) => {
    const start = performance.now();
    detect(text);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('Masker', () => {
  it('keeps the text around a value', () => {
    expect(mask('DB_PASSWORD=Winter2026Rain # prod')).toBe('DB_PASSWORD=[SECRET_1] # prod');
  });

  it('uses the same name for the same value, across pastes', () => {
    const masker = new Masker();
    expect(mask('a@acme.in b@acme.in a@acme.in', masker)).toBe('[EMAIL_1] [EMAIL_2] [EMAIL_1]');
    expect(mask('c@acme.in a@acme.in', masker)).toBe('[EMAIL_3] [EMAIL_1]');
  });

  it('leaves nothing to find in its own output', () => {
    for (const { text } of SAMPLES) expect(values(mask(text))).toEqual([]);
  });
});
