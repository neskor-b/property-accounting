import { useEffect, useEffectEvent, useRef } from 'react';
import type { FieldValues, UseFormReset } from 'react-hook-form';

/**
 * Returns a wrapper for the form's save. A newer `version` resets the form to
 * `defaults` when the form is clean or when the wrapped save produced that
 * version; a background refetch never discards unsaved edits. A failed save is
 * rethrown unchanged.
 */
export function useFollowSavedRecord<Input extends FieldValues>(record: {
  readonly version: string;
  readonly defaults: Input;
  readonly isDirty: boolean;
  readonly reset: UseFormReset<Input>;
}): (save: () => Promise<void>) => Promise<void> {
  const { version, defaults, isDirty, reset } = record;
  const loadedVersion = useRef(version);
  const resetAfterSuccessfulSave = useRef(false);

  // Callers build `defaults` during render, a new object every time; read through an effect event,
  // it no longer makes the effect below run on every render of the form.
  const resetToDefaults = useEffectEvent(() => reset(defaults));

  // The saved record is an authoritative value that arrives later, and `reset` is an imperative
  // call into the form store, so it cannot be derived during render.
  useEffect(() => {
    const receivedNewerVersion = loadedVersion.current !== version;
    if (receivedNewerVersion && (resetAfterSuccessfulSave.current || !isDirty)) {
      resetToDefaults();
      resetAfterSuccessfulSave.current = false;
      loadedVersion.current = version;
    }
  }, [version, isDirty]);

  return async (save) => {
    resetAfterSuccessfulSave.current = true;
    try {
      await save();
    } catch (error) {
      resetAfterSuccessfulSave.current = false;
      throw error;
    }
  };
}
