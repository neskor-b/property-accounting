import { randomBytes } from 'node:crypto';

// The same readable alphabet as `renderer/lib/generate-accounting-number.ts`: 0/O and 1/I are
// left out, and thirty-two symbols let each random byte map without modulo bias.
const readableAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const groups = 3;
const groupLength = 4;

/** A locally generated nomenclature number `GEN-INV-XXXX-XXXX-XXXX` for a card the file gave none. */
export function createGeneratedNomenclatureNumber(): string {
  const bytes = randomBytes(groups * groupLength);
  const symbols = Array.from(bytes, (byte) => readableAlphabet[byte & 31]).join('');
  const parts = Array.from({ length: groups }, (_, group) =>
    symbols.slice(group * groupLength, (group + 1) * groupLength),
  );
  return `GEN-INV-${parts.join('-')}`;
}
