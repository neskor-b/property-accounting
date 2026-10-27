import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import type { PageDto } from '../page';
import type { OperationStateDto } from '../operations/contract';
import { identifierRequestSchema, identifierSchema } from '../ipc/identifier';
import { recordTagsRequestSchema } from '../record-tags/contract';

/** A document as the list and the card header show it. */
export type DocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly statusName: string;
  readonly registerId: string | null;
  readonly registerName: string | null;
  readonly registerEntryNumber: string | null;
  readonly registeredOn: string | null;
  readonly isSigned: boolean;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Short working labels of the clerk; the order is the order of entry. */
  readonly tags: readonly string[];
};

export type LinkedOperationLineDto = {
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Start date of the party share; `null` — in storage. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
};

export type LinkedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly lines: readonly LinkedOperationLineDto[];
};

export type DocumentCardDto = DocumentDto & {
  /** Distinct inventory cards that list this document on their «Документи» tab. */
  readonly linkedInventoryCount: number;
  readonly linkedDocuments: readonly DocumentDto[];
  readonly linkedOperations: readonly LinkedOperationDto[];
};

/** What a create or an update returns: the stored document and what the clerk should be warned of. */
export type DocumentSaveDto = {
  readonly document: DocumentDto;
  readonly warnings: readonly {
    readonly code: 'POSSIBLE_DUPLICATE_DOCUMENT';
    readonly message: 'Можливий дублікат документа';
  }[];
};

/** Overlapping reminder categories supported by the document registry. */
export type DocumentAttentionFilter = 'UNSIGNED' | 'SIGNED_WITHOUT_POSTING' | 'UNFINISHED';

const optionalTextSchema = z.string().nullable();

const documentSearchRequestSchema = z.strictObject({
  query: z.string(),
  // The same limit and the same reason as in `inventorySearchRequestSchema`.
  ids: z.array(identifierSchema).max(200).optional(),
  // A set, never a single id: the basis-document field narrows to every type in an operation
  // type's allowed list (§8.2.1). `undefined` means "no type filter"; `[]` means "no document
  // qualifies", which is exactly what an empty allowed list means when an operation is posted.
  documentTypeIds: z.array(identifierSchema).optional(),
  statusId: identifierSchema.optional(),
  registerId: identifierSchema.optional(),
  linkedToInventory: z.literal(true).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  completion: z.enum(['UNFINISHED', 'FINAL']).optional(),
  attention: z.enum(['UNSIGNED', 'SIGNED_WITHOUT_POSTING', 'UNFINISHED']).optional(),
  limit: z.number().int().positive().max(200).optional(),
  offset: z.number().int().nonnegative().optional(),
});

/**
 * Requisites and registration. Editing a document goes through this shape and nothing wider:
 * status and the signature flag travel on their own channels, so the update channel cannot
 * express a change to either.
 */
const documentDetailsShape = {
  documentTypeId: identifierSchema,
  number: optionalTextSchema,
  documentDate: optionalTextSchema,
  registerId: identifierSchema.nullable(),
  registerEntryNumber: optionalTextSchema,
  registeredOn: optionalTextSchema,
  note: optionalTextSchema,
};
const documentDetailsRequestSchema = z.strictObject(documentDetailsShape);
const documentCreateRequestSchema = z.strictObject({
  ...documentDetailsShape,
  statusId: identifierSchema,
  isSigned: z.boolean(),
});
const documentUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: documentDetailsRequestSchema,
});
const documentStatusRequestSchema = z.strictObject({
  id: identifierSchema,
  statusId: identifierSchema,
});
const documentSignedRequestSchema = z.strictObject({
  id: identifierSchema,
  isSigned: z.boolean(),
});
const documentLinkRequestSchema = z.strictObject({
  sourceDocumentId: identifierSchema,
  targetDocumentId: identifierSchema,
});

export type DocumentSearchRequest = z.infer<typeof documentSearchRequestSchema>;
export type DocumentDetailsRequest = z.infer<typeof documentDetailsRequestSchema>;
export type DocumentCreateRequest = z.infer<typeof documentCreateRequestSchema>;
export type DocumentUpdateRequest = z.infer<typeof documentUpdateRequestSchema>;
export type DocumentStatusRequest = z.infer<typeof documentStatusRequestSchema>;
export type DocumentSignedRequest = z.infer<typeof documentSignedRequestSchema>;
export type DocumentLinkRequest = z.infer<typeof documentLinkRequestSchema>;

/** The `documents` namespace of `AccountingApi`. */
export const documentsChannels = {
  list: defineChannel<PageDto<DocumentDto>>()({
    name: 'accounting:documents:list',
    request: documentSearchRequestSchema,
  }),
  getCard: defineChannel<DocumentCardDto | null>()({
    name: 'accounting:documents:get-card',
    request: identifierRequestSchema,
  }),
  create: defineChannel<DocumentSaveDto>()({
    name: 'accounting:documents:create',
    request: documentCreateRequestSchema,
  }),
  update: defineChannel<DocumentSaveDto>()({
    name: 'accounting:documents:update',
    request: documentUpdateRequestSchema,
  }),
  setStatus: defineChannel<DocumentDto>()({
    name: 'accounting:documents:set-status',
    request: documentStatusRequestSchema,
  }),
  setSigned: defineChannel<DocumentDto>()({
    name: 'accounting:documents:set-signed',
    request: documentSignedRequestSchema,
  }),
  delete: defineChannel<void>()({
    name: 'accounting:documents:delete',
    request: identifierRequestSchema,
  }),
  setTags: defineChannel<readonly string[]>()({
    name: 'accounting:documents:set-tags',
    request: recordTagsRequestSchema,
  }),
  link: defineChannel<void>()({
    name: 'accounting:documents:link',
    request: documentLinkRequestSchema,
  }),
  unlink: defineChannel<void>()({
    name: 'accounting:documents:unlink',
    request: documentLinkRequestSchema,
  }),
} as const;
