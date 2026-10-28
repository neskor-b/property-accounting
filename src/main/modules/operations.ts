import type BetterSqlite3 from 'better-sqlite3';
import { OperationCommands } from '../../application/operations/operation-commands';
import { OperationQueries } from '../../application/operations/operation-queries';
import { RecordTagCommands } from '../../application/record-tags/record-tag-commands';
import { SqliteBalanceProjection } from '../../infrastructure/database/operations/sqlite-balance-projection';
import { SqliteBasisDocumentLinks } from '../../infrastructure/database/operations/sqlite-basis-document-links';
import { SqliteOperationJournal } from '../../infrastructure/database/operations/sqlite-operation-journal';
import { SqliteReferenceStates } from '../../infrastructure/database/operations/sqlite-reference-states';
import { SqliteOperationReader } from '../../infrastructure/database/operations/sqlite-operation-reader';
import { SqliteOperationTypeReader } from '../../infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteDocumentTypeReader } from '../../infrastructure/database/document-types/sqlite-document-type-reader';
import { SqliteRecordTagWriter } from '../../infrastructure/database/record-tags/sqlite-record-tag-writer';
import { operationsChannels } from '../../shared/operations/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** Commands, screen reads and tag writes exposed by the operations feature. */
export type OperationsModule = {
  readonly commands: Pick<
    OperationCommands<BetterSqlite3.Database>,
    'post' | 'postWithin' | 'update' | 'deleteDraft' | 'deletePosted' | 'rebuildBalances'
  >;
  readonly queries: Pick<
    OperationQueries,
    'list' | 'getCard' | 'availableBalances' | 'sourcePeople' | 'checkBalances'
  >;
  readonly tags: Pick<RecordTagCommands, 'setOperationTags'>;
};
/** Wires accounting commands and independent reads against the same working database. */
export function createOperationsModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system'>,
): OperationsModule {
  return {
    commands: new OperationCommands({
      transactions: context.transactions,
      journal: new SqliteOperationJournal(context.system),
      balances: new SqliteBalanceProjection(),
      references: new SqliteReferenceStates(),
      basisLinks: new SqliteBasisDocumentLinks(),
      operationTypes: new SqliteOperationTypeReader(context.sqlite),
      documentTypes: new SqliteDocumentTypeReader(context.sqlite),
      system: context.system,
    }),
    queries: new OperationQueries(new SqliteOperationReader(context.sqlite)),
    tags: new RecordTagCommands(context.transactions, new SqliteRecordTagWriter()),
  };
}
/** Registers every operations channel through sender checking and its strict request schema. */
export function registerOperationsIpc(handle: Handle, module: OperationsModule): void {
  handle(operationsChannels.post, (request) => module.commands.post(request));
  handle(operationsChannels.update, ({ id, request }) => module.commands.update(id, request));
  handle(operationsChannels.deleteDraft, ({ id }) => module.commands.deleteDraft(id));
  handle(operationsChannels.deletePosted, ({ id }) => module.commands.deletePosted(id));
  handle(operationsChannels.setTags, ({ id, labels }) => module.tags.setOperationTags(id, labels));
  handle(operationsChannels.list, (request) => module.queries.list(request));
  handle(operationsChannels.getCard, ({ id }) => module.queries.getCard(id));
  handle(operationsChannels.availableBalances, (request) =>
    module.queries.availableBalances(request),
  );
  handle(operationsChannels.sourcePeople, (request) => module.queries.sourcePeople(request));
}
