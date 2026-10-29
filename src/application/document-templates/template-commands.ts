import {
  buildTemplateForm,
  validateComputations,
  type Computation,
  type TemplateFieldKindSetting,
  checkFieldRole,
  fieldKindHasCase,
  fieldKindTakesRole,
  hasTemplateField,
  roleNameTaken,
  templateRoleName,
  type TemplateFieldKind,
  type TemplateForm,
} from '../../domain/document-templates';
import type { GrammaticalCase } from '../../domain/inflection';
import { err, ok, type Result } from '../../domain/result';
import type { DocxTemplateEngine, TemplateWriter } from './ports';
import type { TransactionRunner } from '../transaction-runner';

import { storageFailure } from '../storage-failure';
import type { TemplateFailure } from './failures';
export type TemplateFieldRoleChoice = { roleId: string } | { newRoleName: string };

export type TemplateSourceIdentity = { createId(): string; sha256(bytes: Uint8Array): string };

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

/** Accepts a non-empty document title of at most 200 characters. */
export function validTitle(title: string): boolean {
  return title.trim().length > 0 && title.trim().length <= 200;
}

/** Changes template source metadata and field setup in one owned transaction per command. */
export class TemplateCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: TemplateWriter<Transaction>,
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
    return this.transactions.run<{ id: string }, TemplateFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!/\.docx$/i.test(input.fileName))
          return err({
            code: 'TEMPLATE_SOURCE_NOT_DOCX',
            message: 'Підтримуються лише файли .docx. Збережіть документ у Word як .docx',
          });
        if (input.bytes.length > 10 * 1024 * 1024)
          return err({
            code: 'TEMPLATE_SOURCE_TOO_LARGE',
            message: 'Розмір шаблону перевищує 10 МБ',
          });
        const form = this.readForm(input.bytes);
        if (!form.ok) return form;
        const name = input.fileName.slice(0, -5);
        if (!validTitle(name))
          return err({
            code: 'TEMPLATE_NAME_INVALID',
            message: 'Назва шаблону має містити від 1 до 200 символів',
          });
        const id = this.identity.createId();
        this.repository.insert(transaction, {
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

  public setFieldKind(input: {
    templateId: string;
    list: string | null;
    name: string;
    kind: TemplateFieldKind;
    computation?: Computation | null;
    attributeId: string | null;
    role: TemplateFieldRoleChoice | null;
  }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find(transaction, { id: input.templateId });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        const address = { list: input.list, name: input.name };
        if (!hasTemplateField(form.value, address)) return err(templateFieldNotFound);
        if (
          input.kind === 'PERSON_ATTRIBUTE' &&
          (input.attributeId === null ||
            !this.repository.personAttributeExists(transaction, { attributeId: input.attributeId }))
        ) {
          return err(personAttributeNotFound);
        }
        if ((input.kind === 'COMPUTED') !== (input.computation != null))
          return err({
            code: 'TEMPLATE_COMPUTATION_INVALID',
            message: 'Налаштуйте обчислення поля',
          });
        const existingKinds = this.repository.listFieldKinds(transaction, {
          templateId: input.templateId,
        });
        const replacement: TemplateFieldKindSetting[] =
          input.kind === 'TEXT'
            ? []
            : input.kind === 'COMPUTED' && input.computation
              ? [{ ...address, kind: 'COMPUTED', computation: input.computation }]
              : input.kind === 'PERSON_ATTRIBUTE' && input.attributeId
                ? [{ ...address, kind: 'PERSON_ATTRIBUTE', attributeId: input.attributeId }]
                : [
                    {
                      ...address,
                      kind: input.kind as Exclude<
                        TemplateFieldKind,
                        'TEXT' | 'PERSON_ATTRIBUTE' | 'COMPUTED'
                      >,
                    },
                  ];
        const checkedComputations = validateComputations({
          form: form.value,
          fieldKinds: [
            ...existingKinds.filter(
              (setting) => setting.list !== address.list || setting.name !== address.name,
            ),
            ...replacement,
          ],
        });
        if (!checkedComputations.ok) return checkedComputations;
        const roles = this.repository.listRoles(transaction, { templateId: input.templateId });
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
          roleId = this.repository.insertRole(transaction, {
            templateId: input.templateId,
            list: input.list,
            name: newRole.name,
          }).id;
        }
        this.repository.saveFieldKind(transaction, {
          templateId: input.templateId,
          address,
          kind: input.kind,
          computation: input.computation,
          attributeId: input.attributeId,
        });
        this.repository.saveFieldRole(transaction, {
          templateId: input.templateId,
          address,
          roleId,
        });
        if (!fieldKindHasCase(input.kind)) {
          this.repository.saveFieldCase(transaction, {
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
        const template = this.repository.find(transaction, { id: input.templateId });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        const address = { list: input.list, name: input.name };
        if (!hasTemplateField(form.value, address)) return err(templateFieldNotFound);
        const stored = this.repository
          .listFieldKinds(transaction, { templateId: input.templateId })
          .find((setting) => setting.list === address.list && setting.name === address.name);
        if (!stored || !fieldKindHasCase(stored.kind)) return err(fieldCaseNotApplicable);
        this.repository.saveFieldCase(transaction, {
          templateId: input.templateId,
          address,
          grammaticalCase: input.grammaticalCase,
        });
        return ok(undefined);
      },
    });
  }

  public rename(input: { id: string; name: string }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const name = input.name.trim();
        if (!validTitle(name))
          return err({
            code: 'TEMPLATE_NAME_INVALID',
            message: 'Назва шаблону має містити від 1 до 200 символів',
          });
        if (!this.repository.find(transaction, { id: input.id })) return err(templateNotFound);
        this.repository.rename(transaction, { id: input.id, name });
        return ok(undefined);
      },
    });
  }

  public delete(id: string): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.repository.find(transaction, { id })) return err(templateNotFound);
        this.repository.delete(transaction, { id });
        return ok(undefined);
      },
    });
  }
}
