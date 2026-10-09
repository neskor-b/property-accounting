import type { z } from 'zod';
import type { Result } from './result';

/** The IPC name of an accounting channel: `accounting:<namespace>:<action>`. */
export type ChannelName = `accounting:${string}`;

/**
 * One IPC channel described once: its name, the schema main validates the request with, and the
 * response type. Preload, `AccountingApi` and the main-process registration all derive from it.
 */
export type ChannelDefinition<Schema extends z.ZodType, Response> = {
  readonly name: ChannelName;
  /** `z.strictObject(...)`, or `z.undefined()` for a channel that takes no request. */
  readonly request: Schema;
  /** Type-only marker for the response; never set at runtime. */
  readonly response?: Response;
};

/** Binds the response type, then takes the name and the request schema: defineChannel<InventoryCardDto>()({ name, request }). */
export function defineChannel<Response>(): <Schema extends z.ZodType>(definition: {
  readonly name: ChannelName;
  readonly request: Schema;
}) => ChannelDefinition<Schema, Response> {
  return (definition) => ({ name: definition.name, request: definition.request });
}

/** The request a caller passes, before main parses it. */
export type RequestOf<D> = D extends ChannelDefinition<infer S, unknown> ? z.input<S> : never;

/** The request a main-process handler receives after parsing. */
export type ParsedRequestOf<D> =
  D extends ChannelDefinition<infer S, unknown> ? z.output<S> : never;

/** The value of a successful response. */
export type ResponseOf<D> = D extends ChannelDefinition<z.ZodType, infer R> ? R : never;

/** The channels of one `AccountingApi` namespace, keyed by method name. */
export type NamespaceChannels = Readonly<Record<string, ChannelDefinition<z.ZodType, unknown>>>;

/** Every described namespace, keyed by namespace name. */
export type ChannelRegistry = Readonly<Record<string, NamespaceChannels>>;

type ChannelMethod<D> = [RequestOf<D>] extends [undefined]
  ? () => Promise<Result<ResponseOf<D>>>
  : (request: RequestOf<D>) => Promise<Result<ResponseOf<D>>>;

/** A namespace of `AccountingApi`: one method per channel, taking its request (nothing when the schema is `z.undefined()`). */
export type ChannelApi<Channels extends NamespaceChannels> = {
  readonly [M in keyof Channels]: ChannelMethod<Channels[M]>;
};

/** The API generated from a registry: one frozen namespace per entry. */
export type RegistryApi<Registry extends ChannelRegistry> = {
  readonly [N in keyof Registry]: ChannelApi<Registry[N]>;
};
