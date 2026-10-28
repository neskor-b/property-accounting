import type { IpcMainInvokeEvent } from 'electron';
import { z, type ZodType } from 'zod';

import type { Result as DomainResult } from '../../domain/result';

import type { PublicError, Result } from '../../shared/ipc/result';
import type { ChannelName } from '../../shared/ipc/channel';

type ApplicationFailure = PublicError;

/** What a main-process handler returns before `publicResult` turns it into the public shape. */
export type ApplicationResult<Value> = DomainResult<Value, ApplicationFailure>;

export type IpcHandler = (event: IpcMainInvokeEvent, request: unknown) => Promise<Result<unknown>>;

type IpcRegistrar = {
  handle(channel: string, handler: IpcHandler): void;
};

type Diagnostics = {
  error(input: {
    readonly code: PublicError['code'];
    readonly module: ChannelName;
    readonly error: unknown;
  }): void;
};

/** Capabilities needed to register and secure a channel; business services live in feature modules. */
export type SecureHandlerContext = {
  readonly registrar: IpcRegistrar;
  readonly isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  readonly diagnostics: Diagnostics;
};

const invalidRequest: PublicError = {
  code: 'INVALID_REQUEST',
  message: 'Некоректні дані запиту',
};

const unauthorizedSender: PublicError = {
  code: 'UNAUTHORIZED_IPC_SENDER',
  message: 'Запит надійшов із недозволеного контексту',
};

const internalError: PublicError = {
  code: 'INTERNAL_ERROR',
  message: 'Не вдалося виконати запит',
};

function success<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function failure(error: PublicError): Result<never> {
  return { ok: false, error };
}

function recordUnexpectedFailure(
  diagnostics: Diagnostics,
  diagnostic: Parameters<Diagnostics['error']>[0],
): void {
  try {
    diagnostics.error(diagnostic);
  } catch {
    // Diagnostics are best-effort and must never replace the stable IPC result.
  }
}

/**
 * Turns a handler's `ApplicationResult` into the public `Result`, copying only the fields each
 * failure code may carry. Storage, render and inflection failures are also recorded in diagnostics.
 */
export function publicResult<Value>(input: {
  readonly result: ApplicationResult<Value>;
  readonly diagnostics: Diagnostics;
  readonly channel: ChannelName;
}): Result<Value> {
  if (input.result.ok) {
    return success(input.result.value);
  }
  if (
    input.result.error.code === 'STORAGE_FAILURE' ||
    input.result.error.code === 'CATALOG_VALUE_OVERFLOW' ||
    input.result.error.code === 'TEMPLATE_RENDER_FAILED' ||
    input.result.error.code === 'INFLECTION_FAILED'
  ) {
    recordUnexpectedFailure(input.diagnostics, {
      code: input.result.error.code,
      module: input.channel,
      error: new Error(input.result.error.code),
    });
  }
  if (input.result.error.code === 'DOCUMENT_HAS_OPERATIONS') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      operationCount: input.result.error.operationCount,
    });
  }
  if (input.result.error.code === 'INVENTORY_ITEM_IN_USE') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      inventoryItemId: input.result.error.inventoryItemId,
      links: input.result.error.links,
    });
  }
  if (input.result.error.code === 'CATALOG_RECORD_IN_USE') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      links: input.result.error.links,
    });
  }
  if (input.result.error.code === 'BASIS_DOCUMENT_GROUP_REQUIRED')
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      basisGroupIds: input.result.error.basisGroupIds,
    });
  if (input.result.error.code === 'BASIS_DOCUMENT_GROUP_MULTIPLE')
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      basisGroupId: input.result.error.basisGroupId,
      documentTypeIds: input.result.error.documentTypeIds,
    });
  if (input.result.error.code === 'BASIS_DOCUMENT_REQUIRED') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      documentTypeIds: input.result.error.documentTypeIds,
    });
  }
  if (
    input.result.error.code === 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED' ||
    input.result.error.code === 'BASIS_DOCUMENT_TYPE_DUPLICATE' ||
    input.result.error.code === 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT'
  ) {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      documentTypeId: input.result.error.documentTypeId,
    });
  }
  if (input.result.error.code === 'TEMPLATE_MARKUP_INVALID') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      issues: input.result.error.issues,
    });
  }
  if (input.result.error.code === 'GENERATION_VALUES_INVALID') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      keys: input.result.error.keys,
    });
  }
  return failure({
    code: input.result.error.code,
    message: input.result.error.message,
  });
}

/**
 * Wraps a handler with the sender check and request validation, in that order. A thrown error
 * becomes `INTERNAL_ERROR` and is recorded in diagnostics once.
 */
export function secureHandler<Schema extends ZodType, Value>(input: {
  readonly channel: ChannelName;
  readonly schema: Schema;
  readonly isTrustedSender: SecureHandlerContext['isTrustedSender'];
  readonly diagnostics: Diagnostics;
  readonly invoke: (request: z.output<Schema>) => Promise<Value>;
  readonly mapValue?: (value: Value) => Result<unknown>;
}): IpcHandler {
  return async (event, rawRequest) => {
    if (!input.isTrustedSender(event)) {
      return failure(unauthorizedSender);
    }
    const request = input.schema.safeParse(rawRequest);
    if (!request.success) {
      return failure(invalidRequest);
    }
    try {
      const value = await input.invoke(request.data);
      return input.mapValue ? input.mapValue(value) : success(value);
    } catch (error) {
      recordUnexpectedFailure(input.diagnostics, {
        code: internalError.code,
        module: input.channel,
        error,
      });
      return failure(internalError);
    }
  };
}
