import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import {
  responsiblePersonAttributeActivateRequestSchema, responsiblePersonAttributeSetShownInTableRequestSchema, responsiblePersonAttributeCreateRequestSchema, responsiblePersonAttributeDeactivateRequestSchema,
  responsiblePersonAttributeListRequestSchema, responsiblePersonAttributeDeleteRequestSchema,
  responsiblePersonAttributeRenameRequestSchema, responsiblePersonCreateRequestSchema,
  responsiblePersonListRequestSchema, responsiblePersonUpdateRequestSchema,
  responsiblePersonAssignToLocationRequestSchema, responsiblePersonUnassignFromLocationRequestSchema,
} from '../shared/schemas';
import type { Result } from '../shared/contracts';
import { publicResult, register, type RegisterIpcHandlersInput } from './register-ipc';

// Own-property entries only: an attribute id is never a prototype key.
const attributeValueList = (values: Record<string, string>) =>
  Object.entries(values).map(([attributeId, value]) => ({ attributeId, value }));

export function registerResponsiblePeopleIpc(input: RegisterIpcHandlersInput): void {
  const { responsiblePersonAttributes: attributes, responsiblePeople: people, locationAssignments } = input.services;
  const command = (channel: IpcChannel) => (result: Result<unknown>) =>
    publicResult({ result, diagnostics: input.diagnostics, channel });

  register(input, { channel: ipcChannels.responsiblePersonAttributeList, schema: responsiblePersonAttributeListRequestSchema, invoke: () => attributes.list(), mapValue: command(ipcChannels.responsiblePersonAttributeList) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeCreate, schema: responsiblePersonAttributeCreateRequestSchema, invoke: ({ name }) => attributes.create(name), mapValue: command(ipcChannels.responsiblePersonAttributeCreate) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeRename, schema: responsiblePersonAttributeRenameRequestSchema, invoke: (request) => attributes.rename(request), mapValue: command(ipcChannels.responsiblePersonAttributeRename) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeSetShownInTable, schema: responsiblePersonAttributeSetShownInTableRequestSchema, invoke: (request) => attributes.setShownInTable(request), mapValue: command(ipcChannels.responsiblePersonAttributeSetShownInTable) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeActivate, schema: responsiblePersonAttributeActivateRequestSchema, invoke: ({ id }) => attributes.activate(id), mapValue: command(ipcChannels.responsiblePersonAttributeActivate) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeDeactivate, schema: responsiblePersonAttributeDeactivateRequestSchema, invoke: ({ id }) => attributes.deactivate(id), mapValue: command(ipcChannels.responsiblePersonAttributeDeactivate) });
  register(input, { channel: ipcChannels.responsiblePersonAttributeDelete, schema: responsiblePersonAttributeDeleteRequestSchema, invoke: ({ id }) => attributes.delete(id), mapValue: command(ipcChannels.responsiblePersonAttributeDelete) });
  register(input, { channel: ipcChannels.responsiblePersonList, schema: responsiblePersonListRequestSchema, invoke: ({ includeInactive }) => people.list({ includeInactive: includeInactive ?? false }), mapValue: command(ipcChannels.responsiblePersonList) });
  register(input, { channel: ipcChannels.responsiblePersonCreate, schema: responsiblePersonCreateRequestSchema, invoke: ({ attributeValues, ...person }) => people.create({ ...person, attributeValues: attributeValueList(attributeValues) }), mapValue: command(ipcChannels.responsiblePersonCreate) });
  register(input, { channel: ipcChannels.responsiblePersonUpdate, schema: responsiblePersonUpdateRequestSchema, invoke: ({ attributeValues, ...person }) => people.update({ ...person, attributeValues: attributeValueList(attributeValues) }), mapValue: command(ipcChannels.responsiblePersonUpdate) });
  register(input, { channel: ipcChannels.responsiblePersonAssignToLocation, schema: responsiblePersonAssignToLocationRequestSchema, invoke: (request) => locationAssignments.assign(request), mapValue: command(ipcChannels.responsiblePersonAssignToLocation) });
  register(input, { channel: ipcChannels.responsiblePersonUnassignFromLocation, schema: responsiblePersonUnassignFromLocationRequestSchema, invoke: (request) => locationAssignments.unassign(request), mapValue: command(ipcChannels.responsiblePersonUnassignFromLocation) });
}
