import { z } from 'zod';
import {
  labelLayouts,
  labelQrFields,
  maxLabelCopies,
  type LabelsGenerateRequest,
} from '../../../shared/labels/contract';

const copiesMessage = `Від 1 до ${maxLabelCopies}`;

export const labelFormSchema = z.object({
  cards: z
    .array(
      z.object({
        inventoryItemId: z.string(),
        nomenclatureNumber: z.string(),
        name: z.string(),
        copies: z
          .number({ error: copiesMessage })
          .int(copiesMessage)
          .min(1, copiesMessage)
          .max(maxLabelCopies, copiesMessage),
      }),
    )
    .min(1),
  fields: z.array(z.enum(labelQrFields)).min(1, 'Оберіть хоча б один реквізит'),
  layout: z.enum(labelLayouts),
});

export type LabelFormValues = z.infer<typeof labelFormSchema>;

export const labelFormDefaults: LabelFormValues = {
  cards: [],
  fields: ['NOMENCLATURE_NUMBER', 'NAME'],
  layout: 'STANDARD',
};

/** The IPC request for a validated form. */
export function labelsRequestFrom(values: LabelFormValues): LabelsGenerateRequest {
  return {
    cards: values.cards.map(({ inventoryItemId, copies }) => ({ inventoryItemId, copies })),
    fields: values.fields,
    layout: values.layout,
  };
}
