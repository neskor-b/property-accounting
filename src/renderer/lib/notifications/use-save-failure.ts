import { App as AntdApp } from 'antd';
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { failureNotification, publicErrorOf } from '../invoke-accounting-api';

/**
 * Handles a failed form save. A public refusal whose code `fieldFor` maps to a
 * field is put on that field, which is focused; any other failure, including
 * a refusal `fieldFor` maps to `null`, becomes a toast titled `message`.
 * Entered values are never reset, so the user can correct and retry.
 */
export function useSaveFailure<Input extends FieldValues>(options: {
  readonly setError: UseFormSetError<Input>;
  readonly message: string;
}): (error: unknown, fieldFor: (code: string) => FieldPath<Input> | null) => void {
  const { notification } = AntdApp.useApp();
  const { setError, message } = options;
  return (error, fieldFor) => {
    const failure = publicErrorOf(error, message);
    const field = failure ? fieldFor(failure.code) : null;
    if (failure && field) {
      setError(field, { type: 'server', message: failure.message }, { shouldFocus: true });
      return;
    }
    notification.error(failureNotification(error, message));
  };
}
