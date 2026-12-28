/** The text on each side of a value. */
export interface Context {
  before: string;
  after: string;
}

/** Checksum used by payment cards. */
export function isLuhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const VERHOEFF_MULTIPLY = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
] as const;

const VERHOEFF_PERMUTE = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
] as const;

/** Checksum used by Aadhaar numbers. */
export function isVerhoeffValid(digits: string): boolean {
  let check = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    check = VERHOEFF_MULTIPLY[check]![VERHOEFF_PERMUTE[i % 8]![digit]!]!;
  }
  return digits.length > 0 && check === 0;
}

const CODE_REFERENCE = /^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$]|\[|\()|[$<{%]|\*{3})/;

/**
 * Decides whether the value in `password = value` looks like a real secret
 * and not a placeholder or a reference such as `process.env.PASSWORD`.
 */
export function looksLikeSecretValue(value: string): boolean {
  if (CODE_REFERENCE.test(value)) return false;
  if (/^(?:your|example|changeme|placeholder|xxx)/i.test(value)) return false;
  return /\d/.test(value) && /[A-Za-z]/.test(value);
}

/** Words that describe a password, as in "the password is wrong". */
const DESCRIBES_PASSWORD =
  /^(?:\w+(?:ed|ing|able|ible)|already|always|blank|broken|case-sensitive|compulsory|confidential|correct|default|different|easy|either|empty|encrypt|hidden|identical|important|incorrect|insecure|invalid|irrelevant|known|mandatory|missing|never|obvious|optional|plaintext|private|public|safe|secret|secure|sensitive|simple|strong|stronger|temporary|unknown|unsafe|usually|valid|weaker|without|working|written|wrong|(?:base64|sha-?\d+|md5|bcrypt|argon2)\S*|.*(?:-encoded|-protected|-character|-characters|-digit))$/i;

/** Decides whether X in "the password is X" is a password and not a description. */
export function looksLikeSpokenPassword(value: string, { after }: Context): boolean {
  if (CODE_REFERENCE.test(value) || DESCRIBES_PASSWORD.test(value)) return false;
  if (/\d/.test(value)) return true;
  // A plain word counts only if the statement ends there, unlike "is stored in the vault".
  return /^["'`]?(?:[.,;:!)]|\s*$|[ \t\r]*\n|\s+and\b)/i.test(after);
}

/** An ID or amount right before the number, such as "order no. " or `"user_id": `. */
const NUMBER_IS_ID =
  /(?:(?:^|[^a-z])(?:order|invoice|ticket|tracking|ref|reference|txn|transaction|utr|awb|ids?|uid|sku|serial|account|acct|a\/c|case|booking|pnr|receipt|bill|batch|code|otp|pin|timestamp|epoch|size|offset|count|total|amount|price|rs|inr|usd|version|build|seed|hash|isbn)|(?:order|user|item|product|customer|request|session|payment|account|ticket|employee)id)(?:[\s:#.,"'_-]|\d{10}|number|num|no|is|was|id){0,8}$/i;
const PHONE_KEY = /(?:phone|mobile|contact|whatsapp)\w*["']?\s*:\s*$/i;
/** Code, currency, or a number stored under some other JSON key. */
const NUMBER_IN_CODE = /(?:[=<>*%[$₹€£#]|\w\(|["']\s*:)\s*$/;
const UNIT_AFTER = /^\s*(?:(?:ms|ns|us|s|secs?|seconds|bytes?|[kmgt]b|rows|records|users|items|rupees|inr|usd)\b|[%*<>=])/i;

/** Decides whether a 10-digit number with no hint is a phone number and not an ID. */
export function looksLikePhone(value: string, { before, after }: Context): boolean {
  // Round numbers are amounts or counts.
  if (value.endsWith('00000')) return false;
  const line = before.slice(before.lastIndexOf('\n') + 1);
  if (PHONE_KEY.test(line)) return true;
  return !NUMBER_IS_ID.test(line) && !NUMBER_IN_CODE.test(line) && !UNIT_AFTER.test(after);
}
