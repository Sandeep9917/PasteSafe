import { describe, expect, it } from 'vitest';
import { MAX_FILE_SIZE, mayBeText, readText, withText } from '../../src/content/files';

const file = (content: BlobPart, name: string, type = '') => new File([content], name, { type });

describe('files', () => {
  it.each([
    ['.env', '', true],
    ['data.json', 'application/json', true],
    ['logo.svg', 'image/svg+xml', true],
    ['photo.png', 'image/png', false],
    ['cv.pdf', 'application/pdf', false],
    ['cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', false],
  ])('%s may be text: %s %s', (name, type, expected) => {
    expect(mayBeText(file('', name, type))).toBe(expected);
  });

  it('reads text, and skips binary and very big files', async () => {
    expect(await readText(file('a=1', '.env'))).toBe('a=1');
    expect(await readText(file('a\0b', 'unknown'))).toBeNull();
    expect(await readText(file('a'.repeat(MAX_FILE_SIZE + 1), 'big.log'))).toBeNull();
  });

  it('keeps the name and type of a masked file', async () => {
    const masked = withText(file('secret', 'a.csv', 'text/csv'), '[SECRET_1]');
    expect([masked.name, masked.type, await masked.text()]).toEqual(['a.csv', 'text/csv', '[SECRET_1]']);
  });
});
