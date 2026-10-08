import {
  buildTemplateForm,
  checkFieldRole,
  fieldKindHasCase,
  fieldKindTakesRole,
  hasTemplateField,
  roleNameTaken,
  templateRoleName,
  type GenerationValuesError,
  type TemplateFieldCaseSetting,
  type TemplateFieldKind,
  type TemplateFieldKindSetting,
  type TemplateFieldRoleSetting,
  type TemplateForm,
  type TemplateMarkupError,
  type TemplateRole,
  type TemplateRoleFailure,
} from '../../../domain/document-templates';
import type { GrammaticalCase } from '../../../domain/inflection';
import { err, ok, type Result } from '../../../domain/result';
import type {
  DocxTemplateEngine,
  TemplateRenderError,
  TemplateSourceError,
} from '../../ports/docx-template-engine';
import type {
  DocumentTemplateRepository,
  TemplateListSource,
  TemplateSummary,
} from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type TemplateFailure =
  | TemplateSourceError
  | TemplateMarkupError
  | TemplateRenderError
  | GenerationValuesError
  | TemplateRoleFailure
  | {
      code:
        | 'TEMPLATE_SOURCE_NOT_DOCX'
        | 'TEMPLATE_SOURCE_TOO_LARGE'
        | 'TEMPLATE_NOT_FOUND'
        | 'GENERATED_DOCUMENT_NOT_FOUND'
        | 'FILE_OPEN_FAILED'
        | 'STORAGE_FAILURE'
        | 'TEMPLATE_NAME_INVALID'
        | 'GENERATED_DOCUMENT_TITLE_INVALID';
      message: string;
    }
  | { code: 'TEMPLATE_FIELD_NOT_FOUND'; message: 'Такого поля немає в шаблоні' }
  | {
      code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE';
      message: 'Для цього типу поля відмінок не задається';
    }
  | { code: 'PERSON_ATTRIBUTE_NOT_FOUND'; message: 'Реквізит не знайдено' }
  | { code: 'CATALOG_RECORD_NOT_FOUND'; message: string; recordType: 'DOCUMENT'; recordId: string };

export type TemplateFieldRoleChoice = { roleId: string } | { newRoleName: string };

export type TemplateSourceIdentity = { createId(): string; sha256(bytes: Uint8Array): string };
export type ListedTemplateSummary = TemplateSummary & { fieldNames: readonly string[] };

export const storageFailure: TemplateFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти дані документа',
};
export const templateNotFound: TemplateFailure = {
  code: 'TEMPLATE_NOT_FOUND',
  message: 'Шаблон не знайдено',
};
const templateFieldNotFound: TemplateFailure = {
  code: 'TEMPLATE_FIELD_NOT_FOUND',
  message: 'Такого поля немає в шаблоні',
};
const personAttributeNotFound: TemplateFailure = {
  code: 'PERSON_ATTRIBUTE_NOT_FOUND',
  message: 'Реквізит не знайдено',
};
const fieldCaseNotApplicable: TemplateFailure = {
  code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE',
  message: 'Для цього типу поля відмінок не задається',
};

export function validTitle(title: string): boolean {
  return title.trim().length > 0 && title.trim().length <= 200;
}

function withoutBytes(template: TemplateListSource): TemplateSummary {
  return {
    id: template.id,
    name: template.name,
    sourceFileName: template.sourceFileName,
    sourceSha256: template.sourceSha256,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    generatedCount: template.generatedCount,
  };
}

export class ManageDocumentTemplates<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: DocumentTemplateRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
    private readonly identity: TemplateSourceIdentity,
  ) {}

  private readForm(bytes: Uint8Array): Result<TemplateForm, TemplateFailure> {
    const tags = this.engine.readTags(bytes);
    return tags.ok ? buildTemplateForm(tags.value) : tags;
  }

  public import(input: {
    fileName: string;
    bytes: Uint8Array;
  }): Promise<Result<{ id: string }, TemplateFailure>> {
    if (!/\.docx$/i.test(input.fileName))
      return Promise.resolve(
        err({
          code: 'TEMPLATE_SOURCE_NOT_DOCX',
          message: 'Підтримуються лише файли .docx. Збережіть документ у Word як .docx',
        }),
      );
    if (input.bytes.length > 10 * 1024 * 1024)
      return Promise.resolve(
        err({
          code: 'TEMPLATE_SOURCE_TOO_LARGE',
          message: 'Розмір шаблону перевищує 10 МБ',
        }),
      );
    const form = this.readForm(input.bytes);
    if (!form.ok) return Promise.resolve(form);
    const name = input.fileName.slice(0, -5);
    if (!validTitle(name))
      return Promise.resolve(
        err({
          code: 'TEMPLATE_NAME_INVALID',
          message: 'Назва шаблону має містити від 1 до 200 символів',
        }),
      );
    return this.transactions.run<{ id: string }, TemplateFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const id = this.identity.createId();
        this.repository.insert({
          transaction,
          template: {
            id,
            name,
            sourceFileName: input.fileName,
            sourceBytes: input.bytes,
            sourceSha256: this.identity.sha256(input.bytes),
          },
        });
        return ok({ id });
      },
    });
  }

  public get(
    id: string,
  ): Promise<
    Result<
      {
        template: ListedTemplateSummary;
        form: TemplateForm;
        fieldKinds: readonly TemplateFieldKindSetting[];
        fieldCases: readonly TemplateFieldCaseSetting[];
        roles: readonly TemplateRole[];
        fieldRoles: readonly TemplateFieldRoleSetting[];
      },
      TemplateFailure
    >
  > {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        const summary = this.repository.findSummary({ transaction, id });
        if (!summary) return err(templateNotFound);
        return ok({
          template: {
            ...summary,
            fieldNames: [...form.value.fields, ...form.value.lists.map((list) => list.name)],
          },
          form: form.value,
          fieldKinds: this.repository.listFieldKinds({ transaction, templateId: id }),
          fieldCases: this.repository.listFieldCases({ transaction, templateId: id }),
          roles: this.repository.listRoles({ transaction, templateId: id }),
          fieldRoles: this.repository.listFieldRoles({ transaction, templateId: id }),
        });
      },
    });
  }

  public setFieldKind(input: {
    templateId: string;
    list: string | null;
    name: string;
    kind: TemplateFieldKind;
    attributeId: string | null;
    role: TemplateFieldRoleChoice | null;
  }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id: input.templateId });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        const address = { list: input.list, name: input.name };
        if (!hasTemplateField(form.value, address)) return err(templateFieldNotFound);
        if (
          input.kind === 'PERSON_ATTRIBUTE' &&
          (input.attributeId === null ||
            !this.repository.personAttributeExists({ transaction, attributeId: input.attributeId }))
        ) {
          return err(personAttributeNotFound);
        }
        const roles = this.repository.listRoles({ transaction, templateId: input.templateId });
        let roleId: string | null = null;
        let newRole: { name: string } | null = null;
        if (!fieldKindTakesRole(input.kind)) {
          if (input.role !== null)
            return err({
              code: 'TEMPLATE_ROLE_KIND_MISMATCH',
              message: 'Роль не підходить до типу поля',
            });
        } else if (input.role === null) {
          return err({
            code: 'TEMPLATE_FIELD_ROLE_REQUIRED',
            message: 'Для цього типу поля потрібна роль',
          });
        } else if ('roleId' in input.role) {
          const roleIdChosen = input.role.roleId;
          const role = roles.find((candidate) => candidate.id === roleIdChosen);
          if (!role) return err({ code: 'TEMPLATE_ROLE_NOT_FOUND', message: 'Роль не знайдено' });
          const checked = checkFieldRole({ address, fieldKind: input.kind, role });
          if (!checked.ok) return checked;
          roleId = role.id;
        } else {
          const name = templateRoleName(input.role.newRoleName);
          if (!name.ok) return name;
          if (roleNameTaken({ roles, list: input.list, name: name.value }))
            return err({ code: 'TEMPLATE_ROLE_NAME_TAKEN', message: 'Роль з такою назвою вже є' });
          newRole = { name: name.value };
        }
        if (newRole !== null) {
          roleId = this.repository.insertRole({
            transaction,
            templateId: input.templateId,
            list: input.list,
            name: newRole.name,
          }).id;
        }
        this.repository.saveFieldKind({
          transaction,
          templateId: input.templateId,
          address,
          kind: input.kind,
          attributeId: input.attributeId,
        });
        this.repository.saveFieldRole({
          transaction,
          templateId: input.templateId,
          address,
          roleId,
        });
        if (!fieldKindHasCase(input.kind)) {
          this.repository.saveFieldCase({
            transaction,
            templateId: input.templateId,
            address,
            grammaticalCase: 'NOMINATIVE',
          });
        }
        return ok(undefined);
      },
    });
  }

  public setFieldCase(input: {
    templateId: string;
    list: string | null;
    name: string;
    grammaticalCase: GrammaticalCase;
  }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id: input.templateId });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        const address = { list: input.list, name: input.name };
        if (!hasTemplateField(form.value, address)) return err(templateFieldNotFound);
        const stored = this.repository
          .listFieldKinds({ transaction, templateId: input.templateId })
          .find((setting) => setting.list === address.list && setting.name === address.name);
        if (!stored || !fieldKindHasCase(stored.kind)) return err(fieldCaseNotApplicable);
        this.repository.saveFieldCase({
          transaction,
          templateId: input.templateId,
          address,
          grammaticalCase: input.grammaticalCase,
        });
        return ok(undefined);
      },
    });
  }

  public rename(input: { id: string; name: string }): Promise<Result<void, TemplateFailure>> {
    const name = input.name.trim();
    if (!validTitle(name))
      return Promise.resolve(
        err({
          code: 'TEMPLATE_NAME_INVALID',
          message: 'Назва шаблону має містити від 1 до 200 символів',
        }),
      );
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.repository.find({ transaction, id: input.id })) return err(templateNotFound);
        this.repository.rename({ transaction, id: input.id, name });
        return ok(undefined);
      },
    });
  }

  public delete(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.repository.find({ transaction, id })) return err(templateNotFound);
        this.repository.delete({ transaction, id });
        return ok(undefined);
      },
    });
  }

  public readOriginal(
    id: string,
  ): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id });
        return template
          ? ok({ fileName: template.sourceFileName, bytes: template.sourceBytes })
          : err(templateNotFound);
      },
    });
  }

  public list(): Promise<Result<readonly ListedTemplateSummary[], TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const summaries: ListedTemplateSummary[] = [];
        for (const template of this.repository.list({ transaction })) {
          const form = this.readForm(template.sourceBytes);
          if (!form.ok) return form;
          summaries.push({
            ...withoutBytes(template),
            fieldNames: [...form.value.fields, ...form.value.lists.map((list) => list.name)],
          });
        }
        return ok(summaries);
      },
    });
  }
}
