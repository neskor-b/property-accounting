import type {
  TemplateFieldAddress,
  TemplateFieldCaseSetting,
  TemplateFieldKind,
  TemplateFieldKindSetting,
  TemplateFieldRoleSetting,
  TemplateRole,
} from '../../domain/document-templates';
import type { GrammaticalCase } from '../../domain/inflection';

export type StoredTemplate = {
  id: string;
  name: string;
  sourceFileName: string;
  sourceBytes: Uint8Array;
  sourceSha256: string;
  createdAt: string;
  updatedAt: string;
};

export type TemplateSummary = Omit<StoredTemplate, 'sourceBytes'> & {
  generatedCount: number;
};

export type TemplateListSource = TemplateSummary & { sourceBytes: Uint8Array };

export interface DocumentTemplateRepository<Transaction> {
  insert(input: {
    transaction: Transaction;
    template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'>;
  }): StoredTemplate;
  find(input: { transaction: Transaction; id: string }): StoredTemplate | null;
  findSummary(input: { transaction: Transaction; id: string }): TemplateSummary | null;
  list(input: { transaction: Transaction }): readonly TemplateListSource[];
  rename(input: { transaction: Transaction; id: string; name: string }): void;
  delete(input: { transaction: Transaction; id: string }): void;
  listFieldKinds(input: {
    transaction: Transaction;
    templateId: string;
  }): readonly TemplateFieldKindSetting[];
  /** `attributeId` is set exactly when `kind` is `PERSON_ATTRIBUTE`; the other table's row for the address is removed. */
  saveFieldKind(input: {
    transaction: Transaction;
    templateId: string;
    address: TemplateFieldAddress;
    kind: TemplateFieldKind;
    attributeId: string | null;
  }): void;
  /** Inactive attributes exist too: a bound field keeps working after its attribute is deactivated. */
  personAttributeExists(input: { transaction: Transaction; attributeId: string }): boolean;
  listFieldCases(input: {
    transaction: Transaction;
    templateId: string;
  }): readonly TemplateFieldCaseSetting[];
  saveFieldCase(input: {
    transaction: Transaction;
    templateId: string;
    address: TemplateFieldAddress;
    grammaticalCase: GrammaticalCase;
  }): void;
  /** In creation order. */
  listRoles(input: { transaction: Transaction; templateId: string }): readonly TemplateRole[];
  insertRole(input: {
    transaction: Transaction;
    templateId: string;
    list: string | null;
    name: string;
  }): TemplateRole;
  renameRole(input: { transaction: Transaction; roleId: string; name: string }): void;
  /** The role's field bindings go with it. */
  deleteRole(input: { transaction: Transaction; roleId: string }): void;
  listFieldRoles(input: {
    transaction: Transaction;
    templateId: string;
  }): readonly TemplateFieldRoleSetting[];
  /** `null` removes the binding. */
  saveFieldRole(input: {
    transaction: Transaction;
    templateId: string;
    address: TemplateFieldAddress;
    roleId: string | null;
  }): void;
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

export type GeneratedDocumentSummary = Omit<
  StoredGeneratedDocument,
  'fileBytes' | 'inputValuesJson'
> & {
  documentLabel: string | null;
};

export type GeneratedDocumentSearch = {
  query: string;
  templateId?: string;
  documentId?: string;
  limit: number;
  offset: number;
};

export interface GeneratedDocumentRepository<Transaction> {
  insert(input: {
    transaction: Transaction;
    document: Omit<StoredGeneratedDocument, 'id' | 'createdAt' | 'updatedAt'>;
  }): StoredGeneratedDocument;
  find(input: { transaction: Transaction; id: string }): StoredGeneratedDocument | null;
  list(input: { transaction: Transaction; search: GeneratedDocumentSearch }): {
    items: readonly GeneratedDocumentSummary[];
    total: number;
  };
  rename(input: { transaction: Transaction; id: string; title: string }): void;
  setDocument(input: { transaction: Transaction; id: string; documentId: string | null }): void;
  delete(input: { transaction: Transaction; id: string }): void;
  documentExists(input: { transaction: Transaction; documentId: string }): boolean;
}
