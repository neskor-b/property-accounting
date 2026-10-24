import { HomeQueries } from '../../application/home/home-queries';
import { SqliteHomeReader } from '../../infrastructure/database/home/sqlite-home-reader';
import { SqliteOperationReader } from '../../infrastructure/database/operations/sqlite-operation-reader';
import { homeChannels } from '../../shared/home/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The ready home screen query, with no write command or desktop capability. */
export type HomeModule = {
  readonly queries: Pick<
    HomeQueries,
    | 'getOverview'
    | 'getRelationships'
    | 'getReminders'
    | 'getRecentOperations'
    | 'getBalanceHealth'
  >;
};

/** Wires home content and journal health to their independent read adapters. */
export function createHomeModule(context: Pick<ModuleContext, 'sqlite'>): HomeModule {
  return {
    queries: new HomeQueries(
      new SqliteHomeReader(context.sqlite),
      new SqliteOperationReader(context.sqlite),
    ),
  };
}

/** Registers independently validated home reads. */
export function registerHomeIpc(handle: Handle, module: HomeModule): void {
  handle(homeChannels.getOverview, () => module.queries.getOverview());
  handle(homeChannels.getRelationships, (request) => module.queries.getRelationships(request));
  handle(homeChannels.getReminders, () => module.queries.getReminders());
  handle(homeChannels.getRecentOperations, () => module.queries.getRecentOperations());
  handle(homeChannels.getBalanceHealth, () => module.queries.getBalanceHealth());
}
