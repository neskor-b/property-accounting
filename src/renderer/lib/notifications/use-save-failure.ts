import { App as AntdApp } from 'antd';
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import type { PublicError } from '../../../shared/ipc/result';
import { failureNotification, publicErrorOf } from '../invoke-accounting-api';

/**
 * Handles a failed form save. A public refusal that `fieldFor` maps to a field is put on that
 * field, which is focused; an array target puts it on each field, focuses the first, and also
 * shows a summary toast so a cross-field refusal stays visible if configuration removed a field.
 * Any other failure, including a refusal `fieldFor` maps to `null` or to no field, becomes a toast
 * titled `message`. Entered values are never reset, so the user can correct and retry.
 */
export function useSaveFailure<Input extends FieldValues>(options: {
  readonly setError: UseFormSetError<Input>;
  readonly message: string;
}): (
  error: unknown,
  fieldFor: (failure: PublicError) => FieldPath<Input> | readonly FieldPath<Input>[] | null,
) => void {
  const { notification } = AntdApp.useApp();
  const { setError, message } = options;
  return (error, fieldFor) => {
    const failure = publicErrorOf(error, message);
    const target = failure ? fieldFor(failure) : null;
    const fields: readonly FieldPath<Input>[] =
      target === null ? [] : typeof target === 'string' ? [target] : target;
    if (failure && fields.length > 0) {
      fields.forEach((field, index) =>
        setError(field, { type: 'server', message: failure.message }, { shouldFocus: index === 0 }),
      );
      if (typeof target === 'string') return;
    }
    notification.error(failureNotification(error, message));
  };
}
