import type { PublicError, Result } from '../../shared/contracts';

/** The typed failure of a `window.accountingApi` call; callers read only `publicError`. */
export class RendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'RendererError';
  }
}

/**
 * Unwraps an IPC `Result` into its value, or throws `RendererError` so TanStack Query sees an
 * ordinary rejection. `failureMessage` names the call and becomes the message only when the
 * bridge itself failed, with no public refusal to show.
 */
export async function invokeAccountingApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new RendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof RendererError) {
      throw error;
    }
    throw new RendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

/**
 * The public refusal inside a query or mutation error, so a screen can place it next to the field
 * that fixes it. `null` for no error; an error that did not come from the bridge becomes
 * `INTERNAL_ERROR` with `failureMessage`.
 */
export function publicErrorOf(
  error: unknown,
  failureMessage: string,
): PublicError | null {
  if (error === null || error === undefined) {
    return null;
  }
  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: failureMessage };
}

/**
 * A toast's content: `failureMessage` as the title and the public reason as the description,
 * omitted when it would only repeat the title.
 */
export function failureNotification(error: unknown, failureMessage: string) {
  const description = publicErrorOf(error, failureMessage)?.message ?? failureMessage;
  return {
    message: failureMessage,
    description: description === failureMessage ? undefined : description,
  };
}
