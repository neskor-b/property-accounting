import { ReferenceCommands } from '../../application/references/reference-commands';
import { ReferenceQueries } from '../../application/references/reference-queries';
import { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import { referencesChannels } from '../../shared/references/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `references` channels call. */
export type ReferencesModule = {
  readonly commands: Pick<ReferenceCommands, 'create' | 'update' | 'deactivate'>;
  readonly queries: Pick<ReferenceQueries, 'list'>;
};

/** Wires the `references` commands and queries to the SQLite reference store of the given database. */
export function createReferencesModule(context: ModuleContext): ReferencesModule {
  const store = new SqliteReferenceStore(context.sqlite, context.system);
  return {
    commands: new ReferenceCommands(context.transactions, store),
    queries: new ReferenceQueries(store),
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
}
