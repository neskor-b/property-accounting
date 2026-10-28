import { z } from 'zod';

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
    context.addIssue({
      code: 'custom',
      message: 'Вкажіть ціну не більш як з двома знаками після коми',
    });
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

/** The nine requisites both the creation form and the card's edit form show. */
export const inventoryDetailsFormSchema = z.strictObject({
  nomenclatureNumber: z.string().trim().min(1, 'Вкажіть номенклатурний номер'),
  inventoryNumber: z.string().transform(blankTextToNull),
  name: z.string().trim().min(1, 'Вкажіть найменування'),
  unit: z.string().trim().min(1, 'Вкажіть одиницю виміру'),
  unitPrice: z.string().transform(validateHryvniaText),
  bookId: z.string().transform(blankTextToNull),
  categoryId: z.string().transform(blankTextToNull),
  sourceId: z.string().transform(blankTextToNull),
  sheet: z.string().transform(blankTextToNull),
});

export type InventoryDetailsFormValues = z.infer<typeof inventoryDetailsFormSchema>;

export type InventoryDetailsFormInput = z.input<typeof inventoryDetailsFormSchema>;

/** A new card's requisites before anything is typed. */
export const emptyInventoryDetails: InventoryDetailsFormInput = {
  nomenclatureNumber: '',
  inventoryNumber: '',
  name: '',
  unit: '',
  unitPrice: '',
  bookId: '',
  categoryId: '',
  sourceId: '',
  sheet: '',
};

/** The card's edit form shows the requisites as loaded. */
export function inventoryDetailsFormDefaults(inventory: {
  readonly nomenclatureNumber: string;
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookId: string | null;
  readonly categoryId: string | null;
  readonly sourceId: string | null;
  readonly sheet: string | null;
}): InventoryDetailsFormInput {
  return {
    nomenclatureNumber: inventory.nomenclatureNumber,
    inventoryNumber: inventory.inventoryNumber ?? '',
    name: inventory.name,
    unit: inventory.unit,
    unitPrice: minorUnitsToHryvniaText(inventory.unitPriceMinor),
    bookId: inventory.bookId ?? '',
    categoryId: inventory.categoryId ?? '',
    sourceId: inventory.sourceId ?? '',
    sheet: inventory.sheet ?? '',
  };
}
