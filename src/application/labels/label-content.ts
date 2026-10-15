/**
 * What one label says. A QR code carries the chosen card fields as «Назва: значення» lines in the
 * canonical field order; a barcode carries the inventory number alone. The caption printed under
 * the code is always the number and the name, so a label stays readable without a phone.
 * Fails with `LABEL_QR_TOO_LONG` or `LABEL_BARCODE_NOT_ASCII`, both naming the card, before any
 * rendering: the limits are the spec's, not whatever the barcode library happens to tolerate.
 */
import { err, ok, type Result } from '../../domain/result';
import {
  labelQrFields,
  labelQrFieldTitles,
  type LabelCodeRequest,
  type LabelQrField,
} from '../../shared/labels/contract';
import type { InventorySummaryDto } from '../../shared/inventory/contract';
import type { LabelFailure } from './failures';

export type LabelSpec = {
  readonly payload: string;
  readonly captionNumber: string;
  readonly captionName: string;
};

/** A QR of this many UTF-8 bytes still scans reliably at the smallest grid. */
export const maxQrPayloadBytes = 1000;

const code128Characters = /^[\x20-\x7E]+$/;
const utf8 = new TextEncoder();

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `123450` → `1 234,50 грн`; integer arithmetic only. */
function formatPrice(minor: number): string {
  const kopiykas = minor % 100;
  const hryvnias = (minor - kopiykas) / 100;
  return `${groupThousands(String(hryvnias))},${String(kopiykas).padStart(2, '0')} грн`;
}

function fieldValue(card: InventorySummaryDto, field: LabelQrField): string | null {
  switch (field) {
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
  code: LabelCodeRequest,
): Result<LabelSpec, LabelFailure> {
  const caption = { captionNumber: card.inventoryNumber, captionName: card.name };
  if (code.kind === 'BARCODE') {
    if (!code128Characters.test(card.inventoryNumber)) {
      return err({
        code: 'LABEL_BARCODE_NOT_ASCII',
        message: `Номер «${card.inventoryNumber}» містить символи, яких не вміщує штрихкод; оберіть QR-код`,
      });
    }
    return ok({ payload: card.inventoryNumber, ...caption });
  }
  const payload = qrPayload(card, code.fields);
  if (utf8.encode(payload).length > maxQrPayloadBytes) {
    return err({
      code: 'LABEL_QR_TOO_LONG',
      message: `Дані картки «${card.inventoryNumber}» завеликі для QR-коду; зніміть частину реквізитів`,
    });
  }
  return ok({ payload, ...caption });
}
