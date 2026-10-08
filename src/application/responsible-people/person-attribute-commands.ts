import { normalizeAttributeName } from '../../domain/responsible-people/responsible-people';
import { err, ok, type Result } from '../../domain/result';
import type { PersonAttributeDto } from '../../shared/responsible-people/contract';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { PersonAttributeFailure } from './failures';
import type { ResponsiblePersonWriter } from './ports';

const notFound: PersonAttributeFailure = {
  code: 'PERSON_ATTRIBUTE_NOT_FOUND',
  message: 'Реквізит не знайдено',
};
const nameTaken: PersonAttributeFailure = {
  code: 'PERSON_ATTRIBUTE_NAME_TAKEN',
  message: 'Реквізит з такою назвою вже є',
};
const inUse: PersonAttributeFailure = {
  code: 'PERSON_ATTRIBUTE_IN_USE',
  message:
    'Реквізит використовується в шаблоні документа. Спочатку змініть прив’язку поля в шаблоні або деактивуйте реквізит.',
};

/** Defines, renames, shows, hides and deletes the requisites a responsible person carries. */
export class PersonAttributeCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly people: ResponsiblePersonWriter<Transaction>,
    private readonly createId: () => string,
  ) {}

  public create(name: string): Promise<Result<PersonAttributeDto, PersonAttributeFailure>> {
    return this.transactions.run<PersonAttributeDto, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const normalized = normalizeAttributeName(name);
        if (!normalized.ok) return normalized;
        if (
          this.people.attributeNameTaken(transaction, {
            folded: normalized.value.folded,
            exceptId: null,
          })
        )
          return err(nameTaken);
        const attribute = this.people.insertAttribute(transaction, {
          attribute: {
            id: this.createId(),
            name: normalized.value.name,
            folded: normalized.value.folded,
          },
        });
        return ok(attribute);
      },
    });
  }

  public rename(input: {
    id: string;
    name: string;
  }): Promise<Result<void, PersonAttributeFailure>> {
    return this.transactions.run<void, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const normalized = normalizeAttributeName(input.name);
        if (!normalized.ok) return normalized;
        if (!this.exists(transaction, input.id)) return err(notFound);
        if (
          this.people.attributeNameTaken(transaction, {
            folded: normalized.value.folded,
            exceptId: input.id,
          })
        )
          return err(nameTaken);
        this.people.renameAttribute(transaction, {
          id: input.id,
          name: normalized.value.name,
          folded: normalized.value.folded,
        });
        return ok(undefined);
      },
    });
  }

  public setShownInTable(input: {
    id: string;
    shown: boolean;
  }): Promise<Result<void, PersonAttributeFailure>> {
    return this.transactions.run<void, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.exists(transaction, input.id)) return err(notFound);
        this.people.setAttributeShownInTable(transaction, input);
        return ok(undefined);
      },
    });
  }

  public activate(id: string): Promise<Result<void, PersonAttributeFailure>> {
    return this.transactions.run<void, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.exists(transaction, id)) return err(notFound);
        this.people.activateAttribute(transaction, { id });
        return ok(undefined);
      },
    });
  }

  public deactivate(id: string): Promise<Result<void, PersonAttributeFailure>> {
    return this.transactions.run<void, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.exists(transaction, id)) return err(notFound);
        this.people.deactivateAttribute(transaction, { id });
        return ok(undefined);
      },
    });
  }

  /** Refused while a document template field is bound to the requisite. */
  public delete(id: string): Promise<Result<void, PersonAttributeFailure>> {
    return this.transactions.run<void, PersonAttributeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.exists(transaction, id)) return err(notFound);
        if (this.people.attributeUsedByTemplate(transaction, { id })) return err(inUse);
        this.people.deleteAttribute(transaction, { id });
        return ok(undefined);
      },
    });
  }

  private exists(transaction: Transaction, id: string): boolean {
    return this.people.listAttributes(transaction).some((attribute) => attribute.id === id);
  }
}
