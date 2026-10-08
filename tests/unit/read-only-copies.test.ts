import { describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { createReadOnlyCopies } from '../../src/main/read-only-copies';

describe('read-only copies', () => {
  it('writes each copy into a fresh directory and makes it read-only before opening', async () => {
    const actions: string[] = [];
    const copies = createReadOnlyCopies({
      root: '/user/opened',
      createId: () => 'copy-1',
      writeFile: (path, bytes) => {
        expect(bytes).toEqual(new Uint8Array([1, 2]));
        actions.push(`write:${path}`);
      },
      makeReadOnly: (path) => actions.push(`readonly:${path}`),
      removeDirectory: () => undefined,
      openFile: async (path) => {
        actions.push(`open:${path}`);
        return '';
      },
      revealFile: vi.fn(),
    });

    expect(await copies.open({ fileName: 'template.docx', bytes: new Uint8Array([1, 2]) })).toEqual(
      { status: 'OPENED' },
    );
    const file = join('/user/opened', 'copy-1', 'template.docx');
    expect(actions).toEqual([`write:${file}`, `readonly:${file}`, `open:${file}`]);
  });

  it('reveals the copy when the OS cannot open it and clears stale copies', async () => {
    const revealFile = vi.fn();
    const removeDirectory = vi.fn();
    const copies = createReadOnlyCopies({
      root: '/user/opened',
      createId: () => 'copy-2',
      writeFile: vi.fn(),
      makeReadOnly: vi.fn(),
      removeDirectory,
      openFile: async () => 'no app',
      revealFile,
    });

    expect(await copies.open({ fileName: 'file.docx', bytes: new Uint8Array() })).toEqual({
      status: 'REVEALED',
    });
    expect(revealFile).toHaveBeenCalledWith(join('/user/opened', 'copy-2', 'file.docx'));
    copies.clearOnStartup(vi.fn());
    expect(removeDirectory).toHaveBeenCalledWith('/user/opened');
  });

  it('continues startup and records sanitized cleanup failure if an opened copy is locked', () => {
    const diagnostic = vi.fn();
    const copies = createReadOnlyCopies({
      root: '/user/opened',
      createId: () => 'copy-3',
      writeFile: vi.fn(),
      makeReadOnly: vi.fn(),
      removeDirectory: () => {
        throw Object.assign(new Error('private file path'), { code: 'EBUSY' });
      },
      openFile: async () => '',
      revealFile: vi.fn(),
    });
    expect(() => copies.clearOnStartup(diagnostic)).not.toThrow();
    expect(diagnostic).toHaveBeenCalledWith({
      code: 'STORAGE_FAILURE',
      module: 'startup:opened-copies',
      error: expect.any(Error),
    });
    expect(diagnostic.mock.calls[0][0].error.message).not.toContain('private file path');
    diagnostic.mockImplementation(() => {
      throw new Error('log unavailable');
    });
    const startupSteps: string[] = [];
    expect(() => {
      copies.clearOnStartup(diagnostic);
      startupSteps.push('database-and-window');
    }).not.toThrow();
    expect(startupSteps).toEqual(['database-and-window']);
  });
});
