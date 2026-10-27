/**
 * What one label says. The QR code carries the chosen card fields as «Назва: значення» lines in
 * the canonical field order; the caption printed beside it is always the number and the name, so
 * a label stays readable without a phone. Fails with `LABEL_QR_TOO_LONG`, naming the card, before
 * any rendering: the limit is the spec's, not whatever the QR library happens to tolerate.
 */
import { err, ok, type Result } from '../../domain/result';
import { labelQrFields, labelQrFieldTitles, type LabelQrField } from '../../shared/labels/contract';
import type { InventorySummaryDto } from '../../shared/inventory/contract';
import type { LabelFailure } from './failures';

export type LabelSpec = {
  readonly payload: string;
  readonly captionNumber: string;
  readonly captionName: string;
};

/** A QR of this many UTF-8 bytes still scans reliably at the printed size. */
export const maxQrPayloadBytes = 1000;

const utf8 = new TextEncoder();

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `123450` → `1 234,50 грн`; the digits are split as text, so no arithmetic touches the money. */
function formatPrice(minor: number): string {
  const digits = String(minor).padStart(3, '0');
  return `${groupThousands(digits.slice(0, -2))},${digits.slice(-2)} грн`;
}

function fieldValue(card: InventorySummaryDto, field: LabelQrField): string | null {
  switch (field) {
    case 'NOMENCLATURE_NUMBER':
      return card.nomenclatureNumber;
    case 'INVENTORY_NUMBER':
      return card.inventoryNumber;
    case 'NAME':
      return card.name;
    case 'UNIT':
      return card.unit;
    case 'PRICE':
      return formatPrice(card.unitPriceMinor);
    case 'BOOK':
      return card.bookName;
    case 'SHEET':
      return card.sheet;
    case 'CATEGORY':
      return card.categoryName;
    case 'SERVICE_STATE':
      return card.serviceState.kind === 'NONE' ? null : card.serviceStateText;
    case 'SOURCE':
      return card.sourceName;
  }
}

function qrPayload(card: InventorySummaryDto, chosen: readonly LabelQrField[]): string {
  return labelQrFields
    .filter((field) => chosen.includes(field))
    .flatMap((field) => {
      const value = fieldValue(card, field);
      return value === null || value === '' ? [] : [`${labelQrFieldTitles[field]}: ${value}`];
    })
    .join('\n');
}

export function buildLabelSpec(
  card: InventorySummaryDto,
  fields: readonly LabelQrField[],
): Result<LabelSpec, LabelFailure> {
  const payload = qrPayload(card, fields);
  if (utf8.encode(payload).length > maxQrPayloadBytes) {
    return err({
      code: 'LABEL_QR_TOO_LONG',
      message: `Дані картки «${card.nomenclatureNumber}» завеликі для QR-коду; зніміть частину реквізитів`,
    });
  }
  return ok({ payload, captionNumber: card.nomenclatureNumber, captionName: card.name });
}
