import { LocationCommands } from '../../application/locations/location-commands';
import { SqliteLocationAssignmentWriter } from '../../infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteLocationWriter } from '../../infrastructure/database/locations/sqlite-location-writer';
import { locationsChannels } from '../../shared/locations/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `locations` channels call. */
export type LocationsModule = { readonly commands: Pick<LocationCommands, 'update'> };

/** Wires the `locations` commands to the SQLite writers of the given database. */
export function createLocationsModule(context: ModuleContext): LocationsModule {
  return {
    commands: new LocationCommands(
      context.transactions,
      new SqliteLocationWriter(context.system),
      new SqliteLocationAssignmentWriter(),
    ),
  };
}

/** Registers every channel of the `locations` namespace. */
export function registerLocationsIpc(handle: Handle, module: LocationsModule): void {
  handle(locationsChannels.update, (request) => module.commands.update(request));
}
