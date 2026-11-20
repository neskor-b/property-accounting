import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import type { BalanceCheckDto } from '../operations/contract';

/** A column value as the screen sees it; a BLOB is shown as the text «файл, N байт», never as bytes. */
export type MergeValueDto = string | number | null;
export type MergeRowDto = Readonly<Record<string, MergeValueDto>>;

export type MergeRefDto = { readonly root: string; readonly id: string };

/** One distinct content of an aggregate: the sources that hold exactly it and its root row. */
export type MergeVersionDto = {
  readonly sourceIds: readonly string[];
  readonly rootRow: MergeRowDto;
};

/**
 * `sourceIds` are file paths of the copies, or `WORKING` for the working database. `suggestedSourceId`
 * is a hint (the strictly newest `updated_at`), never a decision.
 */
export type MergeConflictDto =
  | {
      readonly kind: 'VERSIONS';
      readonly id: string;
      readonly ref: MergeRefDto;
      readonly versions: readonly MergeVersionDto[];
      readonly differingColumns: readonly string[];
      readonly childrenDiffer: boolean;
      readonly suggestedSourceId: string | null;
    }
  | {
      readonly kind: 'UNIQUE_KEY';
      readonly id: string;
      readonly root: string;
      readonly keyName: string;
      readonly keyColumns: readonly string[];
      readonly values: readonly MergeValueDto[];
      readonly members: readonly {
        readonly ref: MergeRefDto;
        readonly versions: readonly MergeVersionDto[];
      }[];
    };

export type MergeWarningDto = {
  readonly kind: 'POSSIBLE_DUPLICATE_DOCUMENT';
  readonly refs: readonly MergeRefDto[];
};

export type MergeSourceDto = {
  readonly path: string;
  readonly fileName: string;
  readonly checksum: string;
  readonly byteLength: number;
  readonly createdAt: string;
  readonly fresh: number;
  readonly identical: number;
  readonly conflicting: number;
};

export type MergeAnalysisDto = {
  readonly sources: readonly MergeSourceDto[];
  readonly conflicts: readonly MergeConflictDto[];
  readonly warnings: readonly MergeWarningDto[];
  /** No copy brings anything the working database lacks, and nothing conflicts. */
  readonly nothingNew: boolean;
};

export type MergePickOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | { readonly status: 'ANALYSED'; readonly analysis: MergeAnalysisDto };

export type MergeReceiptDto = {
  readonly added: number;
  readonly replaced: number;
  readonly aliased: number;
  readonly identical: number;
  readonly warnings: readonly MergeWarningDto[];
  /** `null` when nothing was applied, so `balances` was not rebuilt. */
  readonly balances: BalanceCheckDto | null;
};

const identifierSchema = z.string().min(1).max(4096);
const refSchema = z.strictObject({ root: z.string().min(1).max(128), id: identifierSchema });
const keyValueSchema = z.union([z.string().max(4096), z.number().safe(), z.null()]);

/** The user's answer to one conflict; main revalidates it against a fresh plan. */
export const mergeDecisionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('VERSION'),
    conflictId: identifierSchema,
    sourceId: identifierSchema,
  }),
  z.strictObject({
    kind: z.literal('SAME_RECORD'),
    conflictId: identifierSchema,
    winner: refSchema,
  }),
  z.strictObject({
    kind: z.literal('DISTINCT'),
    conflictId: identifierSchema,
    newKeyValues: z
      .array(z.strictObject({ ref: refSchema, values: z.array(keyValueSchema).max(8) }))
      .max(100),
  }),
]);
export type MergeDecisionDto = z.infer<typeof mergeDecisionSchema>;

export const mergeApplyRequestSchema = z.strictObject({
  sources: z
    .array(z.strictObject({ path: identifierSchema, checksum: z.string().length(64) }))
    .min(1)
    .max(50),
  decisions: z.array(mergeDecisionSchema).max(100_000),
});

export type MergeApplyRequest = z.infer<typeof mergeApplyRequestSchema>;

/** The paths come from the analysis the user saw; they are never typed or chosen in the renderer. */
export const dataMergeChannels = {
  pickSources: defineChannel<MergePickOutcomeDto>()({
    name: 'accounting:data-merge:pick-sources',
    request: z.undefined(),
  }),
  apply: defineChannel<{ readonly status: 'MERGED'; readonly receipt: MergeReceiptDto }>()({
    name: 'accounting:data-merge:apply',
    request: mergeApplyRequestSchema,
  }),
} as const;
