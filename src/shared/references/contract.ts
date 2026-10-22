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
} as const;
