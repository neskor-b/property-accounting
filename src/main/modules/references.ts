import { ReferenceDeletionCommands } from '../../application/references/reference-deletion-commands';
import { ReferenceCommands } from '../../application/references/reference-commands';
import { ReferenceQueries } from '../../application/references/reference-queries';
import { SqliteReferenceDeletionWriter } from '../../infrastructure/database/references/sqlite-reference-deletion-writer';
import { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import { SqliteReferenceUsageReader } from '../../infrastructure/database/references/sqlite-reference-usage-reader';
import { referencesChannels } from '../../shared/references/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `references` channels call. */
export type ReferencesModule = {
  readonly commands: Pick<ReferenceCommands, 'create' | 'update' | 'deactivate'>;
  readonly deletion: Pick<ReferenceDeletionCommands, 'delete'>;
  readonly queries: Pick<ReferenceQueries, 'list'>;
  readonly usage: Pick<SqliteReferenceUsageReader, 'usage'>;
};

/** Wires the `references` commands and queries to the SQLite reference store of the given database. */
export function createReferencesModule(context: ModuleContext): ReferencesModule {
  const store = new SqliteReferenceStore(context.sqlite, context.system);
  const usage = new SqliteReferenceUsageReader(context.sqlite);
  return {
    commands: new ReferenceCommands(context.transactions, store),
    deletion: new ReferenceDeletionCommands(
      context.transactions,
      usage,
      new SqliteReferenceDeletionWriter(),
    ),
    queries: new ReferenceQueries(store),
    usage,
  };
}

/** Registers every channel of the `references` namespace. */
export function registerReferencesIpc(handle: Handle, module: ReferencesModule): void {
  handle(referencesChannels.list, ({ kind, includeInactive }) =>
    module.queries.list({ kind, includeInactive: includeInactive ?? false }),
  );
  handle(referencesChannels.create, (request) => module.commands.create(request));
  handle(referencesChannels.update, (request) => module.commands.update(request));
  handle(referencesChannels.deactivate, (request) => module.commands.deactivate(request));
  handle(referencesChannels.usage, ({ kind }) => Promise.resolve(module.usage.usage(kind)));
  handle(referencesChannels.delete, (request) => module.deletion.delete(request));
}
