import { basename, join } from 'node:path';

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
  clear(): void;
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
    clear: () => access.removeDirectory(access.root),
  };
}
