import type BetterSqlite3 from 'better-sqlite3';
import { DocumentCommands } from '../../application/documents/document-commands';
import { DocumentQueries } from '../../application/documents/document-queries';
import { RecordTagCommands } from '../../application/record-tags/record-tag-commands';
import { SqliteDocumentTypeReader } from '../../infrastructure/database/document-types/sqlite-document-type-reader';
import { SqliteDocumentReader } from '../../infrastructure/database/documents/sqlite-document-reader';
import { SqliteDocumentWriter } from '../../infrastructure/database/documents/sqlite-document-writer';
import { SqliteRecordTagWriter } from '../../infrastructure/database/record-tags/sqlite-record-tag-writer';
import { documentsChannels } from '../../shared/documents/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `documents` channels call; tags are written by the record-tags commands. */
export type DocumentsModule = {
  readonly commands: Pick<
    DocumentCommands<BetterSqlite3.Database>,
    'create' | 'update' | 'setStatus' | 'setSigned' | 'delete' | 'link' | 'unlink'
  >;
  readonly queries: Pick<DocumentQueries, 'list' | 'getCard'>;
  readonly tags: Pick<RecordTagCommands, 'setDocumentTags'>;
};

/** Wires the `documents` commands and reads to the SQLite adapters of the given database. */
export function createDocumentsModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system'>,
): DocumentsModule {
  return {
    commands: new DocumentCommands(
      context.transactions,
      new SqliteDocumentWriter(context.system),
      new SqliteDocumentTypeReader(context.sqlite),
      context.system,
    ),
    queries: new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
    tags: new RecordTagCommands(context.transactions, new SqliteRecordTagWriter()),
  };
}

/** Registers every channel of the `documents` namespace. */
export function registerDocumentsIpc(handle: Handle, module: DocumentsModule): void {
  handle(documentsChannels.list, (request) => module.queries.list(request));
  handle(documentsChannels.getCard, ({ id }) => module.queries.getCard(id));
  handle(documentsChannels.create, (request) => module.commands.create(request));
  handle(documentsChannels.update, (request) => module.commands.update(request));
  handle(documentsChannels.setStatus, (request) => module.commands.setStatus(request));
  handle(documentsChannels.setSigned, (request) => module.commands.setSigned(request));
  handle(documentsChannels.delete, (request) => module.commands.delete(request));
  handle(documentsChannels.setTags, ({ id, labels }) => module.tags.setDocumentTags(id, labels));
  handle(documentsChannels.link, (request) => module.commands.link(request));
  handle(documentsChannels.unlink, (request) => module.commands.unlink(request));
}
