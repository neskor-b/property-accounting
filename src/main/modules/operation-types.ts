import type BetterSqlite3 from 'better-sqlite3';
import { OperationTypeCommands } from '../../application/operation-types/operation-type-commands';
import { OperationTypeQueries } from '../../application/operation-types/operation-type-queries';
import { SqliteOperationTypeReader } from '../../infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteOperationTypeWriter } from '../../infrastructure/database/operation-types/sqlite-operation-type-writer';
import { operationTypesChannels } from '../../shared/operation-types/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `operationTypes` channels call. */
export type OperationTypesModule = {
  readonly commands: Pick<
    OperationTypeCommands<BetterSqlite3.Database>,
    'create' | 'rename' | 'setBasisDocumentRequired' | 'setAllowedDocumentTypes' | 'deactivate'
  >;
  readonly queries: Pick<OperationTypeQueries, 'list'>;
};

/** Wires the `operation-types` commands and reads to the SQLite adapters of the given database. */
export function createOperationTypesModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system'>,
): OperationTypesModule {
  return {
    commands: new OperationTypeCommands(
      context.transactions,
      new SqliteOperationTypeWriter(),
      context.system,
    ),
    queries: new OperationTypeQueries(new SqliteOperationTypeReader(context.sqlite)),
  };
}

/** Registers every channel of the `operationTypes` namespace. */
export function registerOperationTypesIpc(handle: Handle, module: OperationTypesModule): void {
  handle(operationTypesChannels.list, ({ includeInactive }) =>
    module.queries.list({ includeInactive: includeInactive ?? false }),
  );
  handle(operationTypesChannels.create, (request) => module.commands.create(request));
  handle(operationTypesChannels.rename, (request) => module.commands.rename(request));
  handle(operationTypesChannels.setBasisDocumentRequired, (request) =>
    module.commands.setBasisDocumentRequired(request),
  );
  handle(operationTypesChannels.setAllowedDocumentTypes, (request) =>
    module.commands.setAllowedDocumentTypes(request),
  );
  handle(operationTypesChannels.deactivate, (request) => module.commands.deactivate(request));
}
