import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

/** A person requisite as the settings screen and the person form list it, in display order. */
export type PersonAttributeDto = {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly showInTable: boolean;
};

/** A responsible person with gender, requisite values and every assigned location id. */
export type ResponsiblePersonDto = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly updatedAt: string;
  readonly gender: 'MASCULINE' | 'FEMININE' | null;
  readonly attributeValues: readonly { readonly attributeId: string; readonly value: string }[];
  /** Every assignment, including those to deactivated locations, ordered by location id. */
  readonly locationIds: readonly string[];
};

const personGenderSchema = z.enum(['MASCULINE', 'FEMININE']).nullable();
const attributeValuesSchema = z.record(identifierSchema, z.string());
const attributeIdRequestSchema = z.strictObject({ id: identifierSchema });

const responsiblePersonCreateRequestSchema = z.strictObject({
  name: z.string(),
  gender: personGenderSchema,
  attributeValues: attributeValuesSchema,
  locationIds: z.array(identifierSchema).max(500),
});
const responsiblePersonUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  ...responsiblePersonCreateRequestSchema.shape,
});

/** A new person: attribute values are keyed by attribute id. */
export type ResponsiblePersonCreateRequest = z.infer<typeof responsiblePersonCreateRequestSchema>;
/** The person form's save: the desired state of the person, its requisites and its locations. */
export type ResponsiblePersonUpdateRequest = z.infer<typeof responsiblePersonUpdateRequestSchema>;

/** The `responsiblePeople` namespace of `AccountingApi`. */
export const responsiblePeopleChannels = {
  listAttributes: defineChannel<readonly PersonAttributeDto[]>()({
    name: 'accounting:responsible-person-attributes:list',
    request: z.strictObject({}),
  }),
  createAttribute: defineChannel<PersonAttributeDto>()({
    name: 'accounting:responsible-person-attributes:create',
    request: z.strictObject({ name: z.string() }),
  }),
  renameAttribute: defineChannel<void>()({
    name: 'accounting:responsible-person-attributes:rename',
    request: z.strictObject({ id: identifierSchema, name: z.string() }),
  }),
  setAttributeShownInTable: defineChannel<void>()({
    name: 'accounting:responsible-person-attributes:set-shown-in-table',
    request: z.strictObject({ id: identifierSchema, shown: z.boolean() }),
  }),
  activateAttribute: defineChannel<void>()({
    name: 'accounting:responsible-person-attributes:activate',
    request: attributeIdRequestSchema,
  }),
  deactivateAttribute: defineChannel<void>()({
    name: 'accounting:responsible-person-attributes:deactivate',
    request: attributeIdRequestSchema,
  }),
  deleteAttribute: defineChannel<void>()({
    name: 'accounting:responsible-person-attributes:delete',
    request: attributeIdRequestSchema,
  }),
  list: defineChannel<readonly ResponsiblePersonDto[]>()({
    name: 'accounting:responsible-people:list',
    request: z.strictObject({ includeInactive: z.boolean().optional() }),
  }),
  create: defineChannel<{ readonly id: string }>()({
    name: 'accounting:responsible-people:create',
    request: responsiblePersonCreateRequestSchema,
  }),
  update: defineChannel<void>()({
    name: 'accounting:responsible-people:update',
    request: responsiblePersonUpdateRequestSchema,
  }),
} as const;
