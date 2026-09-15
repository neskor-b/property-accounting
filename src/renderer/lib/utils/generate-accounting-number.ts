export type GeneratedAccountingNumberKind = 'DOCUMENT' | 'INVENTORY';

const prefixByKind: Readonly<Record<GeneratedAccountingNumberKind, string>> = {
  DOCUMENT: 'GEN-DOC',
  INVENTORY: 'GEN-INV',
};

// Ambiguous character pairs (0/O and 1/I) are excluded so the suffix is easy to read aloud
// and copy from paper. Thirty-two symbols also let each random byte map without modulo bias.
const readableAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const randomSuffixLength = 12;
const randomGroupLength = 4;

function readableRandomSuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(randomSuffixLength));
  const suffix = Array.from(bytes, (byte) => readableAlphabet[byte & 31]).join('');
  const groups: string[] = [];
  for (let offset = 0; offset < suffix.length; offset += randomGroupLength) {
    groups.push(suffix.slice(offset, offset + randomGroupLength));
  }
  return groups.join('-');
}

/**
 * Produces a user-visible suggestion, not an entity id. The grouped 60-bit cryptographic
 * suffix keeps the number short and readable while making collisions negligible.
 */
export function generateAccountingNumber(kind: GeneratedAccountingNumberKind): string {
  return `${prefixByKind[kind]}-${readableRandomSuffix()}`;
}
