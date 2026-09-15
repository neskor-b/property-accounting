export type GeneratedAccountingNumberKind = 'DOCUMENT' | 'INVENTORY';

const prefixByKind: Readonly<Record<GeneratedAccountingNumberKind, string>> = {
  DOCUMENT: 'GEN-DOC',
  INVENTORY: 'GEN-INV',
};

// Ambiguous characters (0/O and 1/I/L) are excluded so the suffix is easy to read aloud
// and copy from paper. Thirty-two symbols also let each random byte map without modulo bias.
const readableAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const randomSuffixLength = 8;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function localTimestamp(date: Date): string {
  return [
    date.getFullYear(),
    twoDigits(date.getMonth() + 1),
    twoDigits(date.getDate()),
    '-',
    twoDigits(date.getHours()),
    twoDigits(date.getMinutes()),
    twoDigits(date.getSeconds()),
  ].join('');
}

function readableRandomSuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(randomSuffixLength));
  return Array.from(bytes, (byte) => readableAlphabet[byte & 31]).join('');
}

/**
 * Produces a user-visible suggestion, not an entity id. The time keeps nearby numbers
 * recognisable, while the cryptographic suffix makes collisions negligible without persistence.
 */
export function generateAccountingNumber(kind: GeneratedAccountingNumberKind): string {
  return `${prefixByKind[kind]}-${localTimestamp(new Date())}-${readableRandomSuffix()}`;
}
