import { err, ok, type Result } from '../result';

/**
 * A label is a short working note of the clerk, not an attribute of the business
 * fact. The length limit is not cosmetic: a label must fit into a table cell
 * next to the state, and anything longer is already a note, which a document and an operation have.
 */
export const MAX_TAG_LABEL_LENGTH = 24;
export const MAX_TAGS_PER_RECORD = 6;

declare const tagLabelBrand: unique symbol;

export type TagLabel = string & { readonly [tagLabelBrand]: true };

export type TagLabelError = {
  readonly code:
    'TAG_LABEL_REQUIRED' | 'TAG_LABEL_TOO_LONG' | 'TOO_MANY_TAGS' | 'DUPLICATE_TAG_LABEL';
  readonly message: string;
};

export function foldTagLabel(label: string): string {
  return label.toLocaleLowerCase('uk-UA');
}

function clean(candidate: string): string {
  return candidate
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function normalizeTagLabels(
  raw: readonly string[],
): Result<readonly TagLabel[], TagLabelError> {
  if (raw.length > MAX_TAGS_PER_RECORD) {
    return err({
      code: 'TOO_MANY_TAGS',
      message: `Позначок не може бути більше ніж ${MAX_TAGS_PER_RECORD}`,
    });
  }
  const labels: TagLabel[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    const label = clean(candidate);
    if (label.length === 0) {
      return err({
        code: 'TAG_LABEL_REQUIRED',
        message: 'Позначка не може бути порожньою',
      });
    }
    if (label.length > MAX_TAG_LABEL_LENGTH) {
      return err({
        code: 'TAG_LABEL_TOO_LONG',
        message: `Позначка не може бути довшою за ${MAX_TAG_LABEL_LENGTH} символів`,
      });
    }
    const folded = foldTagLabel(label);
    if (seen.has(folded)) {
      return err({
        code: 'DUPLICATE_TAG_LABEL',
        message: 'Така позначка вже є на цьому записі',
      });
    }
    seen.add(folded);
    labels.push(label as TagLabel);
  }
  return ok(labels);
}
