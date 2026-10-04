import { z } from 'zod';
import type { InventoryServiceStateDto } from '../../../shared/contracts';
import { serviceTermFieldDefaults, serviceTermFieldsShape } from './service-term-fields';

const minorUnitsPerHryvnia = 100n;
const maximumSafeMinorUnits = BigInt(Number.MAX_SAFE_INTEGER);

function blankTextToNull(value: string): string | null {
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? null : trimmedValue;
}

function validateHryvniaText(value: string, context: z.RefinementCtx): number | typeof z.NEVER {
  const trimmedValue = value.trim();
  if (trimmedValue.length === 0) {
    context.addIssue({ code: 'custom', message: 'Вкажіть коректну ціну' });
    return z.NEVER;
  }
  if (trimmedValue.startsWith('-')) {
    context.addIssue({ code: 'custom', message: 'Ціна не може бути від’ємною' });
    return z.NEVER;
  }
  if (/^\d+[.,]\d{3,}$/.test(trimmedValue)) {
    context.addIssue({ code: 'custom', message: 'Вкажіть ціну не більш як з двома знаками після коми' });
    return z.NEVER;
  }

  const hryvniaParts = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(trimmedValue);
  if (!hryvniaParts) {
    context.addIssue({ code: 'custom', message: 'Вкажіть коректну ціну' });
    return z.NEVER;
  }

  const [, wholeHryvnias, fractionalHryvnias = ''] = hryvniaParts;
  const fractionalMinorUnits = fractionalHryvnias.padEnd(2, '0');
  const minorUnits = BigInt(wholeHryvnias) * minorUnitsPerHryvnia + BigInt(fractionalMinorUnits);
  if (minorUnits > maximumSafeMinorUnits) {
    context.addIssue({ code: 'custom', message: 'Ціна занадто велика' });
    return z.NEVER;
  }
  return Number(minorUnits);
}

function minorUnitsToHryvniaText(minorUnits: number): string {
  const value = String(minorUnits).padStart(3, '0');
  return `${value.slice(0, -2)}.${value.slice(-2)}`;
}

/** The seven requisites both the creation form and the card's edit form show. */
export const inventoryDetailsFormSchema = z.strictObject({
  inventoryNumber: z.string().trim().min(1, 'Вкажіть інвентарний номер'),
  name: z.string().trim().min(1, 'Вкажіть найменування'),
  unit: z.string().trim().min(1, 'Вкажіть одиницю виміру'),
  unitPrice: z.string().transform(validateHryvniaText),
  bookId: z.string().transform(blankTextToNull),
  categoryId: z.string().transform(blankTextToNull),
  sheet: z.string().transform(blankTextToNull),
});

export type InventoryDetailsFormValues = z.infer<typeof inventoryDetailsFormSchema>;

export type InventoryDetailsFormInput = z.input<typeof inventoryDetailsFormSchema>;

/** The card's edit form: the requisites plus the service term, which only a card in service has. */
export const inventoryFormSchema = inventoryDetailsFormSchema.extend(serviceTermFieldsShape);

export type InventoryFormValues = z.infer<typeof inventoryFormSchema>;

export type InventoryFormInput = z.input<typeof inventoryFormSchema>;

export function inventoryFormDefaults(inventory: {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookId: string | null;
  readonly categoryId: string | null;
  readonly sheet: string | null;
  readonly serviceState: InventoryServiceStateDto;
}): InventoryFormInput {
  return {
    inventoryNumber: inventory.inventoryNumber,
    name: inventory.name,
    unit: inventory.unit,
    unitPrice: minorUnitsToHryvniaText(inventory.unitPriceMinor),
    bookId: inventory.bookId ?? '',
    categoryId: inventory.categoryId ?? '',
    sheet: inventory.sheet ?? '',
    ...serviceTermFieldDefaults(inventory.serviceState.kind === 'IN_SERVICE' ? inventory.serviceState.term : null),
  };
}
