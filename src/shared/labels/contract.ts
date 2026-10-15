/**
 * The `labels` namespace: one channel that builds a PDF sheet of inventory labels. `cards` name
 * the cards and how many copies of each; `code` says what the code on a label carries.
 * Both main and the renderer read the QR field list and its titles from here, so the checkbox
 * text and the line prefix inside the code cannot drift apart.
 */
import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

/** Card fields a QR code can carry, in the order they appear in the code. */
export const labelQrFields = [
  'INVENTORY_NUMBER',
  'NAME',
  'UNIT',
  'PRICE',
  'BOOK',
  'SHEET',
  'CATEGORY',
  'SERVICE_STATE',
] as const;
export type LabelQrField = (typeof labelQrFields)[number];

/** The line prefix inside a QR code and the checkbox text on the screen. */
export const labelQrFieldTitles: Readonly<Record<LabelQrField, string>> = {
  INVENTORY_NUMBER: 'Інвентарний номер',
  NAME: 'Найменування',
  UNIT: 'Одиниця виміру',
  PRICE: 'Ціна',
  BOOK: 'Книга обліку',
  SHEET: 'Аркуш',
  CATEGORY: 'Категорія',
  SERVICE_STATE: 'Експлуатація',
};

/** Columns × rows of labels on an A4 sheet. */
export const labelGrids = ['3x8', '2x5', '4x12'] as const;
export type LabelGrid = (typeof labelGrids)[number];

/** Copies of one card and labels in one PDF; the screen repeats both for fast feedback. */
export const maxLabelCopies = 100;
export const maxLabelsPerSheet = 500;

const labelCardSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  copies: z.number().int().min(1).max(maxLabelCopies),
});

const labelCodeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('QR'),
    fields: z
      .array(z.enum(labelQrFields))
      .min(1)
      .refine((fields) => new Set(fields).size === fields.length),
  }),
  z.strictObject({ kind: z.literal('BARCODE') }),
]);

const labelsGenerateRequestSchema = z.strictObject({
  cards: z
    .array(labelCardSchema)
    .min(1)
    .max(maxLabelsPerSheet)
    .refine((cards) => new Set(cards.map((card) => card.inventoryItemId)).size === cards.length),
  code: labelCodeSchema,
  grid: z.enum(labelGrids),
});

export type LabelsGenerateRequest = z.infer<typeof labelsGenerateRequestSchema>;
export type LabelCodeRequest = LabelsGenerateRequest['code'];

/** `CANCELLED` — the save dialog was dismissed; nothing was written and it is not a failure. */
export type LabelsGenerateOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | { readonly status: 'CREATED'; readonly filePath: string; readonly labelCount: number };

/** The `labels` namespace of `AccountingApi`. */
export const labelsChannels = {
  generate: defineChannel<LabelsGenerateOutcomeDto>()({
    name: 'accounting:labels:generate',
    request: labelsGenerateRequestSchema,
  }),
} as const;
