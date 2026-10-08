import type { z } from 'zod';
import type { ChannelDefinition } from '../../shared/ipc/channel';
import {
  publicResult,
  secureHandler,
  type ApplicationResult,
  type RegisterIpcHandlersInput,
} from '../register-ipc';

/**
 * Registers one handler for a described channel. The handler receives the parsed request and
 * returns an `ApplicationResult`; reads return `ok(value)`.
 */
export type Handle = <Schema extends z.ZodType, Response>(
  channel: ChannelDefinition<Schema, Response>,
  handler: (request: z.output<Schema>) => Promise<ApplicationResult<Response>>,
) => void;

/**
 * Builds the `handle` every feature module registers its channels with. Each registration checks
 * the sender, then validates the request against the channel schema, then calls the handler; a
 * typed failure passes through `publicResult`, and a thrown error becomes `INTERNAL_ERROR`,
 * recorded in diagnostics once.
 */
export function createHandle(
  context: Pick<RegisterIpcHandlersInput, 'registrar' | 'isTrustedSender' | 'diagnostics'>,
): Handle {
  return (channel, handler) => {
    context.registrar.handle(
      channel.name,
      secureHandler({
        channel: channel.name,
        schema: channel.request,
        isTrustedSender: context.isTrustedSender,
        diagnostics: context.diagnostics,
        invoke: handler,
        mapValue: (result) =>
          publicResult({ result, diagnostics: context.diagnostics, channel: channel.name }),
      }),
    );
  };
}
