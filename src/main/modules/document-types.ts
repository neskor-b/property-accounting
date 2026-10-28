import type BetterSqlite3 from 'better-sqlite3';
import { DocumentTypeCommands } from '../../application/document-types/document-type-commands';
import { DocumentTypeQueries } from '../../application/document-types/document-type-queries';
import { SqliteDocumentTypeReader } from '../../infrastructure/database/document-types/sqlite-document-type-reader';
import { SqliteDocumentTypeWriter } from '../../infrastructure/database/document-types/sqlite-document-type-writer';
import { documentTypesChannels } from '../../shared/document-types/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `documentTypes` channels call. */
export type DocumentTypesModule = {
  readonly commands: Pick<
    DocumentTypeCommands<BetterSqlite3.Database>,
    | 'create'
    | 'rename'
    | 'setRequirements'
    | 'setCausesMovement'
    | 'deactivate'
    | 'replaceStatusRoute'
    | 'setStatusFinality'
    | 'update'
  >;
  readonly queries: Pick<DocumentTypeQueries, 'list' | 'listStatuses'>;
};

/** Wires the `document-types` commands and reads to the SQLite adapters of the given database. */
export function createDocumentTypesModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system'>,
): DocumentTypesModule {
  return {
    commands: new DocumentTypeCommands(
      context.transactions,
      new SqliteDocumentTypeWriter(),
      context.system,
    ),
    queries: new DocumentTypeQueries(new SqliteDocumentTypeReader(context.sqlite)),
  };
}

/** Registers every channel of the `documentTypes` namespace. */
export function registerDocumentTypesIpc(handle: Handle, module: DocumentTypesModule): void {
  handle(documentTypesChannels.list, ({ includeInactive }) =>
    module.queries.list({ includeInactive: includeInactive ?? false }),
  );
  handle(documentTypesChannels.create, (request) => module.commands.create(request));
  handle(documentTypesChannels.rename, (request) => module.commands.rename(request));
  handle(documentTypesChannels.setRequiredFields, (request) =>
    module.commands.setRequirements(request),
  );
  handle(documentTypesChannels.setCausesMovement, (request) =>
    module.commands.setCausesMovement(request),
  );
  handle(documentTypesChannels.listStatuses, ({ documentTypeId, includeInactive }) =>
    module.queries.listStatuses({ documentTypeId, includeInactive: includeInactive ?? false }),
  );
  handle(documentTypesChannels.setStatusRoute, (request) =>
    module.commands.replaceStatusRoute(request),
  );
  handle(documentTypesChannels.setStatusFinality, (request) =>
    module.commands.setStatusFinality(request),
  );
  handle(documentTypesChannels.update, (request) => module.commands.update(request));
  handle(documentTypesChannels.deactivate, (request) => module.commands.deactivate(request));
}
