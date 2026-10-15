/**
 * The `labels` namespace: one channel that builds a PDF sheet of inventory labels. `cards` name
 * the cards and how many copies of each; `fields` say what the QR code on a label carries; `layout` picks the strip size and `startCell` the first free cell of the first sheet (1-based, so a partly used sheet can be printed again).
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

/** The strip layouts of an A4 sheet, from the smallest QR to the largest. */
export const labelLayouts = ['SMALL', 'STANDARD', 'LARGE'] as const;
export type LabelLayout = (typeof labelLayouts)[number];

/**
 * Geometry of one layout, in millimetres: strips in `columns` × `rows`, each `stripWidth` ×
 * `stripHeight` with a square QR zone as wide as the strip is high, holding a `qr`-sized code.
 * The printed page and the screen's capacity hint read the same table.
 */
export type LabelLayoutSpec = {
  readonly columns: number;
  readonly rows: number;
  readonly stripWidth: number;
  readonly stripHeight: number;
  readonly qr: number;
  readonly numberPt: number;
  readonly namePt: number;
  readonly nameLines: number;
};

export const labelLayoutSpecs: Readonly<Record<LabelLayout, LabelLayoutSpec>> = {
  SMALL: {
    columns: 2,
    rows: 9,
    stripWidth: 90,
    stripHeight: 30,
    qr: 24,
    numberPt: 10,
    namePt: 8,
    nameLines: 3,
  },
  STANDARD: {
    columns: 2,
    rows: 7,
    stripWidth: 90,
    stripHeight: 36,
    qr: 30,
    numberPt: 11,
    namePt: 9,
    nameLines: 3,
  },
  LARGE: {
    columns: 1,
    rows: 5,
    stripWidth: 190,
    stripHeight: 50,
    qr: 44,
    numberPt: 14,
    namePt: 11,
    nameLines: 4,
  },
};

/** Labels on one sheet of the layout. */
export function labelsPerSheet(layout: LabelLayout): number {
  const { columns, rows } = labelLayoutSpecs[layout];
  return columns * rows;
}

/** Copies of one card and labels in one PDF; the screen repeats both for fast feedback. */
export const maxLabelCopies = 100;
export const maxLabelsPerSheet = 500;

const labelCardSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  copies: z.number().int().min(1).max(maxLabelCopies),
});

const labelsGenerateRequestSchema = z
  .strictObject({
    cards: z
      .array(labelCardSchema)
      .min(1)
      .max(maxLabelsPerSheet)
      .refine((cards) => new Set(cards.map((card) => card.inventoryItemId)).size === cards.length),
    fields: z
      .array(z.enum(labelQrFields))
      .min(1)
      .refine((fields) => new Set(fields).size === fields.length),
    layout: z.enum(labelLayouts),
    startCell: z.number().int().min(1),
  })
  .refine((request) => request.startCell <= labelsPerSheet(request.layout), {
    path: ['startCell'],
  });

export type LabelsGenerateRequest = z.infer<typeof labelsGenerateRequestSchema>;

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
