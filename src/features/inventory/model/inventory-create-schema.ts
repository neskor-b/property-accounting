import { z } from 'zod';
import { parseQuantityMilli } from '../../../renderer/lib/utils';
import { inventoryFormSchema } from './inventory-form-schema';
import { serviceTermFieldDefaults } from './service-term-fields';

// The calendar itself is the backend's business (OPERATION_DATE_INVALID); the renderer only keeps
// obvious nonsense out of the request, exactly as the document form does.
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

export const inventoryCreateSchema = inventoryFormSchema
  .extend({
    // The fork of §8.2.1. Which operation types fill it is configuration, not code (decision 24) —
    // that list arrives from the operation-types catalog, and only this two-way choice is fixed.
    entry: z.enum(['CARD_ONLY', 'WITH_BALANCE']),
    operationTypeId: z.string(),
    documentId: z.string(),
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
  });

export type InventoryCreateFormInput = z.input<typeof inventoryCreateSchema>;

export type InventoryCreateFormValues = z.output<typeof inventoryCreateSchema>;

export function inventoryCreateDefaults(today: string): InventoryCreateFormInput {
  return {
    inventoryNumber: '',
    name: '',
    unit: '',
    unitPrice: '',
    bookId: '',
    categoryId: '',
    sheet: '',
    ...serviceTermFieldDefaults(null),
    entry: 'CARD_ONLY',
    operationTypeId: '',
    documentId: '',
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
