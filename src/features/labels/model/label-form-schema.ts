import { z } from 'zod';
import {
  labelGrids,
  labelQrFields,
  maxLabelCopies,
  type LabelsGenerateRequest,
} from '../../../shared/labels/contract';

const copiesMessage = `Від 1 до ${maxLabelCopies}`;

export const labelFormSchema = z
  .object({
    cards: z
      .array(
        z.object({
          inventoryItemId: z.string(),
          inventoryNumber: z.string(),
          name: z.string(),
          copies: z
            .number({ error: copiesMessage })
            .int(copiesMessage)
            .min(1, copiesMessage)
            .max(maxLabelCopies, copiesMessage),
        }),
      )
      .min(1),
    codeKind: z.enum(['QR', 'BARCODE']),
    fields: z.array(z.enum(labelQrFields)),
    grid: z.enum(labelGrids),
  })
  .refine((values) => values.codeKind === 'BARCODE' || values.fields.length > 0, {
    path: ['fields'],
    message: 'Оберіть хоча б один реквізит',
  });

export type LabelFormValues = z.infer<typeof labelFormSchema>;

export const labelFormDefaults: LabelFormValues = {
  cards: [],
  codeKind: 'QR',
  fields: ['INVENTORY_NUMBER', 'NAME'],
  grid: '3x8',
};

/** The IPC request for a validated form; a barcode carries no field list. */
export function labelsRequestFrom(values: LabelFormValues): LabelsGenerateRequest {
  return {
    cards: values.cards.map(({ inventoryItemId, copies }) => ({ inventoryItemId, copies })),
    code: values.codeKind === 'QR' ? { kind: 'QR', fields: values.fields } : { kind: 'BARCODE' },
    grid: values.grid,
  };
}
