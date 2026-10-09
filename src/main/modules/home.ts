import { HomeQueries } from '../../application/home/home-queries';
import { SqliteHomeReader } from '../../infrastructure/database/home/sqlite-home-reader';
import { SqliteOperationReader } from '../../infrastructure/database/operations/sqlite-operation-reader';
import { homeChannels } from '../../shared/home/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The ready home screen query, with no write command or desktop capability. */
export type HomeModule = { readonly queries: Pick<HomeQueries, 'getDashboard'> };

/** Wires home content and journal health to their independent read adapters. */
export function createHomeModule(context: Pick<ModuleContext, 'sqlite'>): HomeModule {
  return {
    queries: new HomeQueries(
      new SqliteHomeReader(context.sqlite),
      new SqliteOperationReader(context.sqlite),
    ),
  };
}

/** Registers the one typed home screen channel. */
export function registerHomeIpc(handle: Handle, module: HomeModule): void {
  handle(homeChannels.getDashboard, () => module.queries.getDashboard());
}
