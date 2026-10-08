import {
  buildTemplateForm,
  templateRoleName,
  roleNameTaken,
  type TemplateForm,
  type TemplateRole,
} from '../../../domain/document-templates';
import { err, ok, type Result } from '../../../domain/result';
import type { DocxTemplateEngine } from '../../ports/docx-template-engine';
import type { DocumentTemplateRepository } from '../../ports/document-template-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';
import {
  storageFailure,
  templateNotFound,
  type TemplateFailure,
} from './manage-document-templates';

const listNotFound: TemplateFailure = {
  code: 'TEMPLATE_FIELD_NOT_FOUND',
  message: 'Такого поля немає в шаблоні',
};
const roleNotFound: TemplateFailure = {
  code: 'TEMPLATE_ROLE_NOT_FOUND',
  message: 'Роль не знайдено',
};
const roleNameTakenFailure: TemplateFailure = {
  code: 'TEMPLATE_ROLE_NAME_TAKEN',
  message: 'Роль з такою назвою вже є',
};

export class ManageTemplateRoles<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: DocumentTemplateRepository<Transaction>,
    private readonly engine: DocxTemplateEngine,
  ) {}

  private readForm(bytes: Uint8Array): Result<TemplateForm, TemplateFailure> {
    const tags = this.engine.readTags(bytes);
    return tags.ok ? buildTemplateForm(tags.value) : tags;
  }

  public create(input: {
    templateId: string;
    list: string | null;
    name: string;
  }): Promise<Result<TemplateRole, TemplateFailure>> {
    const name = templateRoleName(input.name);
    if (!name.ok) return Promise.resolve(name);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const template = this.repository.find({ transaction, id: input.templateId });
        if (!template) return err(templateNotFound);
        const form = this.readForm(template.sourceBytes);
        if (!form.ok) return form;
        if (input.list !== null && !form.value.lists.some((list) => list.name === input.list))
          return err(listNotFound);
        const roles = this.repository.listRoles({ transaction, templateId: input.templateId });
        if (roleNameTaken({ roles, list: input.list, name: name.value }))
          return err(roleNameTakenFailure);
        return ok(
          this.repository.insertRole({
            transaction,
            templateId: input.templateId,
            list: input.list,
            name: name.value,
          }),
        );
      },
    });
  }

  public rename(input: {
    templateId: string;
    roleId: string;
    name: string;
  }): Promise<Result<void, TemplateFailure>> {
    const name = templateRoleName(input.name);
    if (!name.ok) return Promise.resolve(name);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.repository.find({ transaction, id: input.templateId }))
          return err(templateNotFound);
        const roles = this.repository.listRoles({ transaction, templateId: input.templateId });
        const role = roles.find((candidate) => candidate.id === input.roleId);
        if (!role) return err(roleNotFound);
        if (roleNameTaken({ roles, list: role.list, name: name.value, exceptId: role.id }))
          return err(roleNameTakenFailure);
        this.repository.renameRole({ transaction, roleId: role.id, name: name.value });
        return ok(undefined);
      },
    });
  }

  /** The role's fields fall back to plain text: a field without a role cannot stay a person field. */
  public delete(input: {
    templateId: string;
    roleId: string;
  }): Promise<Result<void, TemplateFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.repository.find({ transaction, id: input.templateId }))
          return err(templateNotFound);
        const role = this.repository
          .listRoles({ transaction, templateId: input.templateId })
          .find((candidate) => candidate.id === input.roleId);
        if (!role) return err(roleNotFound);
        const fields = this.repository
          .listFieldRoles({ transaction, templateId: input.templateId })
          .filter((setting) => setting.roleId === role.id);
        for (const address of fields) {
          this.repository.saveFieldKind({
            transaction,
            templateId: input.templateId,
            address,
            kind: 'TEXT',
            attributeId: null,
          });
          this.repository.saveFieldCase({
            transaction,
            templateId: input.templateId,
            address,
            grammaticalCase: 'NOMINATIVE',
          });
        }
        this.repository.deleteRole({ transaction, roleId: role.id });
        return ok(undefined);
      },
    });
  }
}
