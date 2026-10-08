import { basename, join } from 'node:path';
import type { DiagnosticsLogger } from '../infrastructure/logging';

type ReadOnlyCopyAccess = {
  root: string;
  writeFile(path: string, bytes: Uint8Array): void;
  makeReadOnly(path: string): void;
  removeDirectory(path: string): void;
  openFile(path: string): Promise<string>;
  revealFile(path: string): void;
  createId(): string;
};

export function createReadOnlyCopies(access: ReadOnlyCopyAccess): {
  open(input: { fileName: string; bytes: Uint8Array }): Promise<{ status: 'OPENED' | 'REVEALED' }>;
  clearOnStartup(reportFailure: DiagnosticsLogger['error']): void;
} {
  return {
    async open({ fileName, bytes }) {
      const path = join(access.root, access.createId(), basename(fileName));
      access.writeFile(path, bytes);
      access.makeReadOnly(path);
      const error = await access.openFile(path);
      if (error === '') return { status: 'OPENED' };
      access.revealFile(path);
      return { status: 'REVEALED' };
    },
    clearOnStartup: (reportFailure) => {
      try {
        access.removeDirectory(access.root);
      } catch {
        // A copy held open by Word can be removed on a later launch.
        try {
          reportFailure({
            code: 'STORAGE_FAILURE',
            module: 'startup:opened-copies',
            error: new Error('opened-copy cleanup failed'),
          });
        } catch {
          // Diagnostics cannot prevent application startup.
        }
      }
    },
  };
}
