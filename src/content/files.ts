/** The detector reads this much in well under a second. */
export const MAX_FILE_SIZE = 10_000_000;

const BINARY_TYPE = /^(?:(?:image|audio|video|font)\/(?!svg)|application\/(?:pdf|zip|gzip|x-7z|x-rar|x-tar|msword|vnd\.))/;

/**
 * Whether the file may hold plain text. This must be decided before reading it,
 * so files with an unknown type, such as `.env`, count as text.
 */
export function mayBeText(file: File): boolean {
  return !BINARY_TYPE.test(file.type);
}

/** Returns null if the file is too big, unreadable or not text after all. */
export async function readText(file: File): Promise<string | null> {
  if (!mayBeText(file) || file.size > MAX_FILE_SIZE) return null;
  try {
    const text = await file.text();
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

export function withText(file: File, text: string): File {
  return new File([text], file.name, { type: file.type, lastModified: file.lastModified });
}
