import { DataQualityQueries } from '../../application/data-quality/data-quality-queries';
import { SqliteReferenceUsageReader } from '../../infrastructure/database/references/sqlite-reference-usage-reader';
import { SqliteDataQualityReader } from '../../infrastructure/database/data-quality/sqlite-data-quality-reader';
import { dataQualityChannels } from '../../shared/data-quality/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The data-quality report query; it has no write command and no desktop capability. */
export type DataQualityModule = { readonly queries: Pick<DataQualityQueries, 'report'> };

/** Wires the report to the read-only SQLite adapter of the given database. */
export function createDataQualityModule(context: Pick<ModuleContext, 'sqlite'>): DataQualityModule {
  return {
    queries: new DataQualityQueries(
      new SqliteDataQualityReader(context.sqlite, new SqliteReferenceUsageReader(context.sqlite)),
    ),
  };
}

/** Registers the one typed `dataQuality` channel. */
export function registerDataQualityIpc(handle: Handle, module: DataQualityModule): void {
  handle(dataQualityChannels.report, () => module.queries.report());
}
