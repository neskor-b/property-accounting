import type {
  TemplateSummaryDto,
  GeneratedDocumentSummaryDto,
  GeneratedDocumentSearchRequest,
} from '../../shared/document-templates/contract';
import type { StorageFailure } from '../storage-failure';
import type {
  TemplateFieldAddress,
  TemplateFieldCaseSetting,
  TemplateFieldKind,
  TemplateFieldKindSetting,
  TemplateFieldRoleSetting,
  GenerationSource,
  TemplateMarkupError,
  TemplateRole,
  TemplateTag,
} from '../../domain/document-templates';
import type {
  GrammaticalCase,
  GrammaticalGender,
  IndirectCase,
  PersonNameParts,
} from '../../domain/inflection';
import type { Result } from '../../domain/result';
import type { MovementPrimitive } from '../../domain/operations/movement';

export type StoredTemplate = {
  id: string;
  name: string;
  sourceFileName: string;
  sourceBytes: Uint8Array;
  sourceSha256: string;
  createdAt: string;
  updatedAt: string;
};

export type TemplateSummary = Omit<TemplateSummaryDto, 'fieldNames'>;

export type TemplateListSource = TemplateSummary & { sourceBytes: Uint8Array };

/** Transaction-bound writes and stored state needed to validate template changes. */
export interface TemplateWriter<Transaction> {
  insert(
    transaction: Transaction,
    input: { template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'> },
  ): StoredTemplate;
  find(transaction: Transaction, input: { id: string }): StoredTemplate | null;
  rename(transaction: Transaction, input: { id: string; name: string }): void;
  delete(transaction: Transaction, input: { id: string }): void;
  listFieldKinds(
    transaction: Transaction,
    input: { templateId: string },
  ): readonly TemplateFieldKindSetting[];
  /** `attributeId` is set exactly when `kind` is `PERSON_ATTRIBUTE`; the other table's row for the address is removed. */
  saveFieldKind(
    transaction: Transaction,
    input: {
      templateId: string;
      address: TemplateFieldAddress;
      kind: TemplateFieldKind;
      attributeId: string | null;
    },
  ): void;
  /** Inactive attributes exist too: a bound field keeps working after its attribute is deactivated. */
  personAttributeExists(transaction: Transaction, input: { attributeId: string }): boolean;
  listFieldCases(
    transaction: Transaction,
    input: { templateId: string },
  ): readonly TemplateFieldCaseSetting[];
  saveFieldCase(
    transaction: Transaction,
    input: { templateId: string; address: TemplateFieldAddress; grammaticalCase: GrammaticalCase },
  ): void;
  /** In creation order. */
  listRoles(transaction: Transaction, input: { templateId: string }): readonly TemplateRole[];
  insertRole(
    transaction: Transaction,
    input: { templateId: string; list: string | null; name: string },
  ): TemplateRole;
  renameRole(transaction: Transaction, input: { roleId: string; name: string }): void;
  /** The role's field bindings go with it. */
  deleteRole(transaction: Transaction, input: { roleId: string }): void;
  listFieldRoles(
    transaction: Transaction,
    input: { templateId: string },
  ): readonly TemplateFieldRoleSetting[];
  /** `null` removes the binding. */
  saveFieldRole(
    transaction: Transaction,
    input: { templateId: string; address: TemplateFieldAddress; roleId: string | null },
  ): void;
}

export type StoredGeneratedDocument = {
  id: string;
  templateId: string | null;
  templateName: string;
  documentId: string | null;
  title: string;
  fileName: string;
  fileBytes: Uint8Array;
  inputValuesJson: string;
  createdAt: string;
  updatedAt: string;
};

export type GeneratedDocumentSummary = GeneratedDocumentSummaryDto;
export type GeneratedDocumentSearch = GeneratedDocumentSearchRequest;

/** Transaction-bound generated files and metadata changes; never opens a transaction. */
export interface GeneratedDocumentWriter<Transaction> {
  insert(
    transaction: Transaction,
    input: { document: Omit<StoredGeneratedDocument, 'id' | 'createdAt' | 'updatedAt'> },
  ): StoredGeneratedDocument;
  find(transaction: Transaction, input: { id: string }): StoredGeneratedDocument | null;
  rename(transaction: Transaction, input: { id: string; title: string }): void;
  setDocument(transaction: Transaction, input: { id: string; documentId: string | null }): void;
  delete(transaction: Transaction, input: { id: string }): void;
  documentExists(transaction: Transaction, input: { documentId: string }): boolean;
}

export type TemplateSourceError = { code: 'TEMPLATE_SOURCE_UNREADABLE'; message: string };
export type TemplateRenderError = { code: 'TEMPLATE_RENDER_FAILED'; message: string };

export interface DocxTemplateEngine {
  readTags(
    bytes: Uint8Array,
  ): Result<readonly TemplateTag[], TemplateSourceError | TemplateMarkupError>;
  render(
    templateBytes: Uint8Array,
    data: Record<string, unknown>,
  ): Result<Uint8Array, TemplateRenderError>;
}

/** What an `Inflector` rejects with when the library cannot inflect; any other error is a defect. */
export class InflectorError extends Error {
  public constructor(options?: { readonly cause: unknown }) {
    super('The inflection library failed', options);
    this.name = 'InflectorError';
  }
}

export interface Inflector {
  /** `null` when the library cannot tell the gender from the given and patronymic names. */
  detectGender(input: {
    givenName: string | null;
    patronymicName: string | null;
  }): Promise<GrammaticalGender | null>;
  inflectName(
    input: PersonNameParts & { gender: GrammaticalGender; grammaticalCase: IndirectCase },
  ): Promise<PersonNameParts>;
}

/** Non-transactional stored records for template screens and file actions. */
export interface DocumentTemplateReader {
  findTemplate(id: string): Result<StoredTemplate | null, StorageFailure>;
  findSummary(id: string): Result<TemplateSummary | null, StorageFailure>;
  listTemplates(): Result<readonly TemplateListSource[], StorageFailure>;
  settings(id: string): Result<
    {
      listFieldKinds: readonly TemplateFieldKindSetting[];
      listFieldCases: readonly TemplateFieldCaseSetting[];
      listRoles: readonly TemplateRole[];
      listFieldRoles: readonly TemplateFieldRoleSetting[];
    },
    StorageFailure
  >;
  findGenerated(id: string): Result<StoredGeneratedDocument | null, StorageFailure>;
  listGenerated(
    search: GeneratedDocumentSearch,
  ): Result<{ items: readonly GeneratedDocumentSummary[]; total: number }, StorageFailure>;
}

type AutofillHolderRecord = { locationId: string; locationName: string; personId: string | null };
/** One movement operation of a document as the autofill reads it; `source` and `destination` depend on the mechanism. */
export type AutofillOperationRecord = {
  id: string;
  operationTypeId: string;
  operationTypeName: string;
  primitive: MovementPrimitive;
  state: 'DRAFT' | 'POSTED';
  operationDate: string;
  createdAt: string;
  /** The one holder of a state mechanism. */
  source: AutofillHolderRecord | null;
  /** `null` for a state mechanism. */
  destination: AutofillHolderRecord | null;
  /** Ordered by creation, then id. */
  lines: readonly { id: string; inventoryItemId: string; quantityMilli: number }[];
};

/** What filling a template from the operations of a document reads; never writes. */
export interface TemplateAutofillReader {
  /** `null` — there is no such document. */
  documentSources(
    documentId: string,
  ): Result<
    { documentDate: string | null; operations: readonly AutofillOperationRecord[] } | null,
    StorageFailure
  >;
  /** The remembered side of each role and source of each field of this template, per operation type. */
  savedChoices(input: {
    templateId: string;
  }): Result<
    readonly { operationTypeId: string; kind: 'ROLE' | 'FIELD'; target: string; value: string }[],
    StorageFailure
  >;
  /** The operation of the newest file of this template for this document, if both still exist. */
  lastSourceOperation(input: {
    templateId: string;
    documentId: string;
  }): Result<string | null, StorageFailure>;
}

/** Transaction-bound remembered choices and the source operation of a generated file; never opens a transaction. */
export interface TemplateAutofillWriter<Transaction> {
  /** `null` — there is no such operation. */
  findOperation(
    transaction: Transaction,
    input: { operationId: string },
  ): { operationTypeId: string; documentId: string | null } | null;
  /** Inserts or replaces the choice of each role and field for this template and operation type. */
  saveChoices(
    transaction: Transaction,
    input: { templateId: string; operationTypeId: string; source: GenerationSource },
  ): void;
  /** Links a newly stored generated file to the operation it was filled from. */
  recordSourceOperation(
    transaction: Transaction,
    input: { generatedDocumentId: string; operationId: string },
  ): void;
}
