import { basisDocumentChoiceSchema } from '../../documents';
import { z } from 'zod';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import { inventoryDetailsFormSchema } from './inventory-form-schema';

// The calendar itself is the backend's business (OPERATION_DATE_INVALID); the renderer only keeps
// obvious nonsense out of the request, exactly as the document form does.
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

export const inventoryCreateSchema = inventoryDetailsFormSchema
  .extend({
    // The fork of specification §8.2.1. Which operation types fill it is configuration; only this
    // two-way choice is fixed.
    entry: z.enum(['CARD_ONLY', 'WITH_BALANCE']),
    operationTypeId: z.string(),
    // Document type id → chosen document id; posting checks which are required (§6.2).
    basisDocuments: basisDocumentChoiceSchema,
    // Empty RHF focus anchors may remain after a type change; they are not selections.
    basisDocumentsGroupFields: z
      .record(z.string().regex(/^[a-zA-Z0-9_-]+$/), z.literal(''))
      .optional(),
    attachedDocumentId: z.string(),
    locationId: z.string(),
    personId: z.string(),
    quantity: z.string(),
    operationDate: z.string(),
  })
  .superRefine((values, context) => {
    if (values.entry === 'CARD_ONLY') {
      return;
    }
    if (values.operationTypeId === '') {
      context.addIssue({
        code: 'custom',
        path: ['operationTypeId'],
        message: 'Оберіть тип операції',
      });
    }
    if (values.locationId === '') {
      context.addIssue({
        code: 'custom',
        path: ['locationId'],
        message: 'Оберіть місце зберігання',
      });
    }
    if (!isoDatePattern.test(values.operationDate)) {
      context.addIssue({
        code: 'custom',
        path: ['operationDate'],
        message: 'Вкажіть дату у форматі РРРР-ММ-ДД',
      });
    }
    const quantityMilli = parseQuantityMilli(values.quantity);
    if (quantityMilli === null) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Вкажіть кількість числом, не більш як з трьома знаками після коми',
      });
      return;
    }
    if (quantityMilli <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Кількість має бути більшою за нуль',
      });
    }
  })
  .transform(({ basisDocumentsGroupFields, ...values }) => {
    // Strict validation accepts only the declared empty UI record, then omits it from output.
    void basisDocumentsGroupFields;
    return values;
  });

export type InventoryCreateFormInput = z.input<typeof inventoryCreateSchema>;

export type InventoryCreateFormValues = z.output<typeof inventoryCreateSchema>;

export function inventoryCreateDefaults(today: string): InventoryCreateFormInput {
  return {
    nomenclatureNumber: '',
    inventoryNumber: '',
    name: '',
    unit: '',
    unitPrice: '',
    bookId: '',
    categoryId: '',
    sourceId: '',
    sheet: '',
    entry: 'CARD_ONLY',
    operationTypeId: '',
    basisDocuments: {},
    attachedDocumentId: '',
    locationId: '',
    personId: '',
    quantity: '',
    // §8.2.1 does not list the date among the fields, but an operation without one does not exist
    // (§6.2), and §4.6 expects entries made days later — so the field is visible with today as a
    // default rather than silently stamped.
    operationDate: today,
  };
}

/**
 * The local calendar date, not the UTC one: `toISOString` in Kyiv names yesterday for three hours
 * every night. `sv-SE` is the locale whose short date format already is `YYYY-MM-DD`.
 */
export function todayIsoDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}
