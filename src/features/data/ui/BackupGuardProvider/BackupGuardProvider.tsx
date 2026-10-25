import { useRef, useState, type ReactNode } from 'react';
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
 * Mounted once in the composition root, above the router. One request at a time: a `guard` call
 * made while another is being checked, open or running resolves `CANCELLED` at once.
 */
export function BackupGuardProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<GuardState>({ status: 'CLOSED' });
  // Claimed synchronously for a request's whole life, from the presence check until it settles, so
  // a second call (double click, stale closure) is turned away instead of replacing the first.
  const requestInProgress = useRef(false);

  async function guard(request: BackupGuardRequest): Promise<BackupGuardOutcome> {
    if (requestInProgress.current) return 'CANCELLED';
    requestInProgress.current = true;
    try {
      if (request.reason !== 'REMINDER' && !(await fetchUserRecordPresence(queryClient))) {
        await runUnguarded(request);
        return 'DONE';
      }
      return await new Promise<BackupGuardOutcome>((resolve, reject) => {
        setState({ status: 'OPEN', request, resolve, reject });
      });
    } finally {
      requestInProgress.current = false;
    }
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
