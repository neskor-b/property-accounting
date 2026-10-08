import {
  normalizeAttributeName,
  type PersonAttributeFailure,
} from '../../../domain/responsible-people';
import { err, ok, type Result } from '../../../domain/result';
import type { PersonAttributeDto } from '../../ports/responsible-people-queries';
import type {
  ResponsiblePersonRepository,
  StoredPersonAttribute,
} from '../../ports/responsible-person-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type PersonAttributesFailure =
  PersonAttributeFailure | { code: 'STORAGE_FAILURE' | 'PERSON_ATTRIBUTE_IN_USE'; message: string };

const storageFailure: PersonAttributesFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти реквізити осіб',
};
const notFound: PersonAttributesFailure = {
  code: 'PERSON_ATTRIBUTE_NOT_FOUND',
  message: 'Реквізит не знайдено',
};
const nameTaken: PersonAttributesFailure = {
  code: 'PERSON_ATTRIBUTE_NAME_TAKEN',
  message: 'Реквізит з такою назвою вже є',
};

const toDto = (attribute: StoredPersonAttribute): PersonAttributeDto => attribute;

export class ManageResponsiblePersonAttributes<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: ResponsiblePersonRepository<Transaction>,
    private readonly createId: () => string,
  ) {}

  public list(): Promise<Result<readonly PersonAttributeDto[], PersonAttributesFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => ok(this.repository.listAttributes({ transaction }).map(toDto)),
    });
  }

  public create(name: string): Promise<Result<PersonAttributeDto, PersonAttributesFailure>> {
    const normalized = normalizeAttributeName(name);
    if (!normalized.ok) return Promise.resolve(normalized);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          this.repository.attributeNameTaken({
            transaction,
            folded: normalized.value.folded,
            exceptId: null,
          })
        )
          return err(nameTaken);
        const attribute = this.repository.insertAttribute({
          transaction,
          attribute: {
            id: this.createId(),
            name: normalized.value.name,
            folded: normalized.value.folded,
          },
        });
        return ok(toDto(attribute));
      },
    });
  }

  public rename(input: {
    id: string;
    name: string;
  }): Promise<Result<void, PersonAttributesFailure>> {
    const normalized = normalizeAttributeName(input.name);
    if (!normalized.ok) return Promise.resolve(normalized);
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          !this.repository
            .listAttributes({ transaction })
            .some((attribute) => attribute.id === input.id)
        )
          return err(notFound);
        if (
          this.repository.attributeNameTaken({
            transaction,
            folded: normalized.value.folded,
            exceptId: input.id,
          })
        )
          return err(nameTaken);
        this.repository.renameAttribute({
          transaction,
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
  }): Promise<Result<void, PersonAttributesFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          !this.repository
            .listAttributes({ transaction })
            .some((attribute) => attribute.id === input.id)
        )
          return err(notFound);
        this.repository.setAttributeShownInTable({ transaction, id: input.id, shown: input.shown });
        return ok(undefined);
      },
    });
  }

  public activate(id: string): Promise<Result<void, PersonAttributesFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          !this.repository.listAttributes({ transaction }).some((attribute) => attribute.id === id)
        )
          return err(notFound);
        this.repository.activateAttribute({ transaction, id });
        return ok(undefined);
      },
    });
  }

  public deactivate(id: string): Promise<Result<void, PersonAttributesFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          !this.repository.listAttributes({ transaction }).some((attribute) => attribute.id === id)
        )
          return err(notFound);
        this.repository.deactivateAttribute({ transaction, id });
        return ok(undefined);
      },
    });
  }
  public delete(id: string): Promise<Result<void, PersonAttributesFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (
          !this.repository.listAttributes({ transaction }).some((attribute) => attribute.id === id)
        )
          return err(notFound);
        if (this.repository.attributeUsedByTemplate({ transaction, id })) {
          return err({
            code: 'PERSON_ATTRIBUTE_IN_USE',
            message:
              'Реквізит використовується в шаблоні документа. Спочатку змініть прив’язку поля в шаблоні або деактивуйте реквізит.',
          });
        }
        this.repository.deleteAttribute({ transaction, id });
        return ok(undefined);
      },
    });
  }
}
