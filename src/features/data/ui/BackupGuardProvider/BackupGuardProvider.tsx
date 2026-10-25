import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fetchUserRecordPresence } from '../../api/data-api';
import {
  BackupGuardContext,
  runUnguarded,
  type BackupGuardOutcome,
  type BackupGuardRequest,
} from '../../model/backup-guard';
import { BackupGuardModal } from '../BackupGuardModal';

type GuardState =
  | { readonly status: 'CLOSED' }
  | {
      readonly status: 'OPEN';
      readonly request: BackupGuardRequest;
      readonly resolve: (outcome: BackupGuardOutcome) => void;
      readonly reject: (error: unknown) => void;
    };

/**
 * Holds the application's single backup modal and gives `useBackupGuard` to everything below it.
 * Mounted once in the composition root, above the router.
 */
export function BackupGuardProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<GuardState>({ status: 'CLOSED' });

  async function guard(request: BackupGuardRequest): Promise<BackupGuardOutcome> {
    if (state.status === 'OPEN') return 'CANCELLED';
    if (request.reason !== 'REMINDER' && !(await fetchUserRecordPresence(queryClient))) {
      await runUnguarded(request);
      return 'DONE';
    }
    return new Promise((resolve, reject) => {
      setState({ status: 'OPEN', request, resolve, reject });
    });
  }

  return (
    <BackupGuardContext.Provider value={{ guard }}>
      {children}
      {state.status === 'OPEN' && (
        <BackupGuardModal
          request={state.request}
          onSettled={(outcome) => {
            void outcome
              .finally(() => setState({ status: 'CLOSED' }))
              .then(state.resolve, state.reject);
          }}
        />
      )}
    </BackupGuardContext.Provider>
  );
}
