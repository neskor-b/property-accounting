import { z } from 'zod';

const moneyMinorUnitMultiplier = 100;

function blankTextToNull(value: string): string | null {
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? null : trimmedValue;
}

export const inventoryFormSchema = z.strictObject({
  inventoryNumber: z.string().trim().min(1, 'Вкажіть інвентарний номер'),
  name: z.string().trim().min(1, 'Вкажіть найменування'),
  unit: z.string().trim().min(1, 'Вкажіть одиницю виміру'),
  unitPrice: z.number().finite('Вкажіть коректну ціну').nonnegative('Ціна не може бути від’ємною')
    .transform((value) => Math.round(value * moneyMinorUnitMultiplier)),
  bookNumber: z.string().transform(blankTextToNull),
  sheet: z.string().transform(blankTextToNull),
});

export type InventoryFormValues = z.infer<typeof inventoryFormSchema>;

export type InventoryFormInput = z.input<typeof inventoryFormSchema>;

export function inventoryFormDefaults(inventory: {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookNumber: string | null;
  readonly sheet: string | null;
}): InventoryFormInput {
  return {
    inventoryNumber: inventory.inventoryNumber,
    name: inventory.name,
    unit: inventory.unit,
    unitPrice: inventory.unitPriceMinor / moneyMinorUnitMultiplier,
    bookNumber: inventory.bookNumber ?? '',
    sheet: inventory.sheet ?? '',
  };
}
