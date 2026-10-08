import { ipcChannels } from '../shared/ipc/channels';
import { locationUpdateRequestSchema } from '../shared/schemas';
import type { Result } from '../shared/ipc/result';
import { publicResult, register, type RegisterIpcHandlersInput } from './register-ipc';

export function registerLocationsIpc(input: RegisterIpcHandlersInput): void {
  const { locations } = input.services;
  const command = (result: Result<unknown>) =>
    publicResult({ result, diagnostics: input.diagnostics, channel: ipcChannels.locationUpdate });

  register(input, {
    channel: ipcChannels.locationUpdate,
    schema: locationUpdateRequestSchema,
    invoke: (request) => locations.update(request),
    mapValue: command,
  });
}
