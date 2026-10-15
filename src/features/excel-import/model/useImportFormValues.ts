import { useWatch } from 'react-hook-form';
import type { ImportFormValues } from './import-form';

/**
 * The whole form as one value, subscribed field by field: `useWatch` over the entire form types
 * its result as deeply partial, which the request builders must not accept. Must be called inside
 * the import form's `FormProvider`; re-renders on every change of any field.
 */
export function useImportFormValues(): ImportFormValues {
  return {
    filePath: useWatch<ImportFormValues, 'filePath'>({ name: 'filePath' }),
    sheet: useWatch<ImportFormValues, 'sheet'>({ name: 'sheet' }),
    headerRow: useWatch<ImportFormValues, 'headerRow'>({ name: 'headerRow' }),
    mapping: useWatch<ImportFormValues, 'mapping'>({ name: 'mapping' }),
    parameters: useWatch<ImportFormValues, 'parameters'>({ name: 'parameters' }),
    decisions: useWatch<ImportFormValues, 'decisions'>({ name: 'decisions' }),
    overrides: useWatch<ImportFormValues, 'overrides'>({ name: 'overrides' }),
  };
}
