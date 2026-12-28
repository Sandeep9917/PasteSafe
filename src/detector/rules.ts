import {
  isLuhnValid,
  isVerhoeffValid,
  looksLikePhone,
  looksLikeSecretValue,
  looksLikeSpokenPassword,
  type Context,
} from './validators';

export const CATEGORIES = {
  secret: 'API keys and passwords',
  email: 'Email addresses',
  phone: 'Phone numbers',
  aadhaar: 'Aadhaar numbers',
  pan: 'PAN numbers',
  upi: 'UPI IDs',
  card: 'Payment cards',
} as const;

export type Category = keyof typeof CATEGORIES;

export interface Rule {
  category: Category;
  /** Shown to the user. */
  label: string;
  /** Used in the replacement, e.g. API_KEY becomes [API_KEY_1]. */
  placeholder: string;
  /**
   * Must have the `g` and `d` flags. If the pattern has a `value` group, only
   * that part is masked, so `password=` stays readable.
   */
  pattern: RegExp;
  validate?: (value: string, context: Context) => boolean;
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');

/**
 * Order matters: when two rules match overlapping text, the earlier rule wins.
 *
 * Patterns run on pasted text of any size, so each one must stay linear. Keep
 * repeats bounded, or anchor them with a lookbehind.
 */
export const RULES: Rule[] = [
  {
    category: 'secret',
    label: 'Private key',
    placeholder: 'PRIVATE_KEY',
    pattern:
      /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----\s*(?:[\w-]{1,40}: [^\n]*\n)*[A-Za-z0-9+/=\s\\]{40,}(?:-----END [A-Z ]{0,30}PRIVATE KEY-----)?/dg,
  },
  {
    category: 'secret',
    label: 'Password in a URL',
    placeholder: 'PASSWORD',
    pattern: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@]{0,100}:(?<value>[^\s/@]{1,200})@/dgi,
    validate: (value) => !/^[$<{%*]/.test(value),
  },
  {
    category: 'secret',
    label: 'AWS access key',
    placeholder: 'AWS_KEY',
    pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/dg,
  },
  {
    category: 'secret',
    label: 'GitHub token',
    placeholder: 'GITHUB_TOKEN',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})/dg,
  },
  {
    category: 'secret',
    label: 'Google API key',
    placeholder: 'GOOGLE_KEY',
    pattern: /\bAIza[\w-]{35}/dg,
  },
  {
    category: 'secret',
    label: 'Slack token',
    placeholder: 'SLACK_TOKEN',
    pattern: /\bxox[abeprs]-[A-Za-z0-9-]{10,250}/dg,
  },
  {
    category: 'secret',
    label: 'Payment gateway key',
    placeholder: 'PAYMENT_KEY',
    pattern: /\b(?:[sr]k_(?:live|test)_[A-Za-z0-9]{16,250}|rzp_(?:live|test)_[A-Za-z0-9]{14})/dg,
  },
  {
    category: 'secret',
    label: 'AI provider key',
    placeholder: 'API_KEY',
    pattern: /(?<![\w-])sk-[\w-]{20,250}/dg,
    // Avoids CSS class names such as "sk-loading-spinner-container".
    validate: (value) => /\d/.test(value),
  },
  {
    category: 'secret',
    label: 'Login token (JWT)',
    placeholder: 'JWT',
    pattern: /\beyJ[\w-]{8,4000}\.eyJ[\w-]{8,8000}\.[\w-]{10,2000}/dg,
  },
  {
    category: 'secret',
    label: 'Password or secret',
    placeholder: 'SECRET',
    pattern:
      /(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["'`]?\s{0,10}(?::=|={1,3}|=>|:)\s{0,10}(?:"(?<value>[^"\n]{8,200})"|'(?<single>[^'\n]{8,200})'|(?<bare>[^\s"'`,;)]{8,200}))/dgi,
    validate: looksLikeSecretValue,
  },
  {
    category: 'secret',
    label: 'Password or secret',
    placeholder: 'SECRET',
    // Plain sentences, such as "the password for the router is mangotree".
    pattern:
      /\b(?:password|passcode|passphrase|pwd)(?:\s(?:for|to|of|on)\s[^\n.?!]{1,40}?)?\s{1,3}(?:is|was)(?:\s(?:now|(?:set|changed)\sto))?:?\s{1,3}["'`]?(?<value>[^\s"'`]{5,99}[^\s"'`.,;:!?)])/dgi,
    validate: looksLikeSpokenPassword,
  },
  {
    category: 'email',
    label: 'Email address',
    placeholder: 'EMAIL',
    pattern: /(?<![\w.%+-])[\w.%+-]{1,64}@(?:[A-Za-z0-9-]{1,63}\.){1,6}[A-Za-z]{2,24}\b/dg,
    validate: (value) =>
      // git@github.com is an SSH address, and icon@2x.png is a file name.
      !/^git@|@(?:[\w-]+\.)?example\.(?:com|org|net)$|\.(?:png|jpe?g|svg|webp|gif)$/i.test(value),
  },
  {
    category: 'upi',
    label: 'UPI ID',
    placeholder: 'UPI_ID',
    pattern:
      /(?<![\w.%+-])[\w.-]{2,64}@(?:okaxis|oksbi|okhdfcbank|okicici|ybl|ibl|axl|paytm|ptsbi|ptaxis|pthdfc|apl|upi)\b(?!\.)/dgi,
  },
  {
    category: 'pan',
    label: 'PAN number',
    placeholder: 'PAN',
    // The fourth letter is the holder type, so only these ten are valid.
    pattern: /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/dg,
  },
  {
    category: 'card',
    label: 'Payment card',
    placeholder: 'CARD',
    pattern: /(?<![\w.-])[2-6]\d{3}(?:[ -]?\d){9,15}(?![\w-]|\.\d)/dg,
    validate: (value) => isLuhnValid(digitsOnly(value)),
  },
  {
    category: 'aadhaar',
    label: 'Aadhaar number',
    placeholder: 'AADHAAR',
    pattern: /(?<![\w.+-]|\d )[2-9]\d{3}([ -]?)\d{4}\1\d{4}(?![\w-]| \d|\.\d)/dg,
    validate: (value) => isVerhoeffValid(digitsOnly(value)),
  },
  {
    category: 'phone',
    label: 'Phone number',
    placeholder: 'PHONE',
    pattern: /(?<![\w+])\+91[ -]?[6-9]\d{4}[ -]?\d{5}(?!\d)/dg,
  },
  {
    category: 'phone',
    label: 'Phone number',
    placeholder: 'PHONE',
    pattern:
      /\b(?:phone|mobile|mob|contact|whatsapp|call|tel)\b[^\d\n]{0,15}(?<value>[6-9]\d{4}[ -]?\d{5})(?!\d)/dgi,
  },
  {
    category: 'phone',
    label: 'Phone number',
    placeholder: 'PHONE',
    // No hint here, so the text around the number must not suggest an ID or amount.
    pattern: /(?<![\w.+/-]|\d )0?[6-9]\d{4}[ -]?\d{5}(?![\w/-]| \d|\.\d)/dg,
    validate: looksLikePhone,
  },
];
