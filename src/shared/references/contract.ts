import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

const referenceKindSchema = z.enum([
  'LOCATION',
  'RESPONSIBLE_PERSON',
  'STATUS',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_CATEGORY',
  'INVENTORY_SOURCE',
]);

const catalogRecordKindSchema = z.enum([
  ...referenceKindSchema.options,
  'DOCUMENT_TYPE',
  'OPERATION_TYPE',
]);

/** Which reference catalog a record belongs to; each kind is one table of the same shape. */
export type ReferenceKind = z.infer<typeof referenceKindSchema>;

/** One reference record; a deactivated record stays listed with `isActive: false`. */
export type ReferenceDto = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

const referenceCreateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  name: z.string(),
});
const referenceUpdateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
  name: z.string(),
});
const referenceDeactivateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
});

/** A new record of `kind`; the name is trimmed and must not be empty. */
export type ReferenceCreateRequest = z.infer<typeof referenceCreateRequestSchema>;
/** Renames record `id` of `kind`. */
export type ReferenceUpdateRequest = z.infer<typeof referenceUpdateRequestSchema>;
/** Deactivates record `id` of `kind`; the row is kept. */
export type ReferenceDeactivateRequest = z.infer<typeof referenceDeactivateRequestSchema>;

/**
 * Every catalog whose records can be deleted when unused: the reference catalogs and the two
 * configuration catalogs with their own features. Only usage and deletion address this wider set;
 * list, create, rename and deactivate stay on `ReferenceKind`.
 */
export type CatalogRecordKind = z.infer<typeof catalogRecordKindSchema>;

const referenceDeleteRequestSchema = z.strictObject({
  kind: catalogRecordKindSchema,
  id: identifierSchema,
});

/** Deletes record `id` of `kind` together with its own data; refused while anything links to it. */
export type ReferenceDeleteRequest = z.infer<typeof referenceDeleteRequestSchema>;

/** One kind of link to a record: how many rows point at it, and the subset worth naming. */
export type ReferenceLinkDto =
  | { readonly code: 'INVENTORY_ITEM'; readonly count: number; readonly archivedCount: number }
  | { readonly code: 'OPERATION'; readonly count: number; readonly draftCount: number }
  | { readonly code: 'DOCUMENT'; readonly count: number }
  | { readonly code: 'DOCUMENT_TYPE_ROUTE'; readonly count: number }
  | { readonly code: 'LOCATION_ASSIGNMENT'; readonly count: number }
  | { readonly code: 'ALLOWED_OPERATION_TYPE'; readonly count: number }
  | { readonly code: 'TEMPLATE_SETTING'; readonly count: number };

export type ReferenceLinkCode = ReferenceLinkDto['code'];

/** A used record; a record absent from a usage list is unused. `links` is non-empty, in the fixed order of its kind. */
export type ReferenceUsageDto = {
  readonly recordId: string;
  readonly links: readonly ReferenceLinkDto[];
};

/** The `references` namespace of `AccountingApi`. */
export const referencesChannels = {
  list: defineChannel<readonly ReferenceDto[]>()({
    name: 'accounting:references:list',
    request: z.strictObject({
      kind: referenceKindSchema,
      includeInactive: z.boolean().optional(),
    }),
  }),
  create: defineChannel<ReferenceDto>()({
    name: 'accounting:references:create',
    request: referenceCreateRequestSchema,
  }),
  update: defineChannel<ReferenceDto>()({
    name: 'accounting:references:update',
    request: referenceUpdateRequestSchema,
  }),
  deactivate: defineChannel<void>()({
    name: 'accounting:references:deactivate',
    request: referenceDeactivateRequestSchema,
  }),
  usage: defineChannel<readonly ReferenceUsageDto[]>()({
    name: 'accounting:references:usage',
    request: z.strictObject({ kind: catalogRecordKindSchema }),
  }),
  delete: defineChannel<void>()({
    name: 'accounting:references:delete',
    request: referenceDeleteRequestSchema,
  }),
} as const;
