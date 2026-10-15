import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import type { ImportCommitDto } from '../../../shared/excel-import/contract';
import { useRegistryIsEmptyQuery } from '../api/excel-import-api';
import type { ImportFormValues } from './import-form';

/** The import's steps; the result travels with the last one. */
export type ImportStep =
  | { readonly step: 'COLUMNS' }
  | { readonly step: 'RECONCILE' }
  | { readonly step: 'SETTINGS' }
  | { readonly step: 'DONE'; readonly result: ImportCommitDto };

/**
 * Walks the import's steps. An empty registry has nothing to reconcile with, so «next» from the
 * columns goes straight to the settings. Whether the registry is empty is read, never copied.
 */
export function useImportFlow() {
  const registryIsEmpty = useRegistryIsEmptyQuery();
  const [state, setState] = useState<ImportStep>({ step: 'COLUMNS' });
  const filePath = useWatch<ImportFormValues, 'filePath'>({ name: 'filePath' });

  return {
    state,
    registryIsEmpty,
    hasFile: filePath !== '',
    toColumns: () => setState({ step: 'COLUMNS' }),
    afterColumns: () =>
      setState({ step: registryIsEmpty.data === true ? 'SETTINGS' : 'RECONCILE' }),
    toSettings: () => setState({ step: 'SETTINGS' }),
    finish: (result: ImportCommitDto) => setState({ step: 'DONE', result }),
  };
}
