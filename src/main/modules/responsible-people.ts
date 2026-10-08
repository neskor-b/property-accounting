import { PersonAttributeCommands } from '../../application/responsible-people/person-attribute-commands';
import { ResponsiblePeopleCommands } from '../../application/responsible-people/responsible-people-commands';
import { ResponsiblePeopleQueries } from '../../application/responsible-people/responsible-people-queries';
import { SqliteLocationAssignmentWriter } from '../../infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteResponsiblePeopleReader } from '../../infrastructure/database/responsible-people/sqlite-responsible-people-reader';
import { SqliteResponsiblePersonWriter } from '../../infrastructure/database/responsible-people/sqlite-responsible-person-writer';
import { responsiblePeopleChannels } from '../../shared/responsible-people/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `responsiblePeople` channels call. */
export type ResponsiblePeopleModule = {
  readonly commands: {
    readonly people: Pick<ResponsiblePeopleCommands, 'create' | 'update'>;
    readonly attributes: Pick<
      PersonAttributeCommands,
      'create' | 'rename' | 'setShownInTable' | 'activate' | 'deactivate' | 'delete'
    >;
  };
  readonly queries: Pick<ResponsiblePeopleQueries, 'list' | 'listAttributes'>;
};

/** Wires the `responsiblePeople` commands and queries to the SQLite adapters of the given database. */
export function createResponsiblePeopleModule(context: ModuleContext): ResponsiblePeopleModule {
  const writer = new SqliteResponsiblePersonWriter(context.system);
  return {
    commands: {
      people: new ResponsiblePeopleCommands(
        context.transactions,
        writer,
        new SqliteLocationAssignmentWriter(),
        context.system.createId,
      ),
      attributes: new PersonAttributeCommands(
        context.transactions,
        writer,
        context.system.createId,
      ),
    },
    queries: new ResponsiblePeopleQueries(new SqliteResponsiblePeopleReader(context.sqlite)),
  };
}

// Own-property entries only: an attribute id is never a prototype key.
const attributeValueList = (values: Record<string, string>) =>
  Object.entries(values).map(([attributeId, value]) => ({ attributeId, value }));

/** Registers every channel of the `responsiblePeople` namespace. */
export function registerResponsiblePeopleIpc(
  handle: Handle,
  module: ResponsiblePeopleModule,
): void {
  const { people, attributes } = module.commands;
  const channels = responsiblePeopleChannels;
  handle(channels.listAttributes, () => module.queries.listAttributes());
  handle(channels.createAttribute, ({ name }) => attributes.create(name));
  handle(channels.renameAttribute, (request) => attributes.rename(request));
  handle(channels.setAttributeShownInTable, (request) => attributes.setShownInTable(request));
  handle(channels.activateAttribute, ({ id }) => attributes.activate(id));
  handle(channels.deactivateAttribute, ({ id }) => attributes.deactivate(id));
  handle(channels.deleteAttribute, ({ id }) => attributes.delete(id));
  handle(channels.list, ({ includeInactive }) =>
    module.queries.list({ includeInactive: includeInactive ?? false }),
  );
  handle(channels.create, ({ attributeValues, ...person }) =>
    people.create({ ...person, attributeValues: attributeValueList(attributeValues) }),
  );
  handle(channels.update, ({ attributeValues, ...person }) =>
    people.update({ ...person, attributeValues: attributeValueList(attributeValues) }),
  );
}
