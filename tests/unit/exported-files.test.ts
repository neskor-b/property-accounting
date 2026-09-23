import { describe, expect, it, vi } from 'vitest';
import { createExportedFiles, type DesktopFileAccess } from '../../src/main/exported-files';

const path = '/Users/someone/Documents/Перелік майна — 2026-09-23.xlsx';

function access(overrides: Partial<DesktopFileAccess> = {}) {
  return {
    fileExists: () => true,
    openFile: async () => '',
    revealFile: vi.fn(),
    ...overrides,
  };
}

describe('createExportedFiles', () => {
  it('opens a file this session exported', async () => {
    const files = createExportedFiles(access());
    files.remember(path);

    await expect(files.open(path)).resolves.toEqual({ status: 'OPENED' });
  });

  it('refuses a path it never wrote, whatever the renderer asks for', async () => {
    const revealFile = vi.fn();
    const openFile = vi.fn(async () => '');
    const files = createExportedFiles(access({ openFile, revealFile }));
    files.remember(path);

    // The whole point of the allowlist: the renderer cannot name an arbitrary file and have the
    // OS launch it (CLAUDE.md §5).
    const result = await files.open('/etc/passwd');

    expect(result).toEqual({ status: 'REFUSED', message: expect.any(String) });
    expect(openFile).not.toHaveBeenCalled();
    expect(revealFile).not.toHaveBeenCalled();
  });

  it('keeps every file of the session, not only the newest', async () => {
    const files = createExportedFiles(access());
    const older = '/Users/someone/Documents/Перелік майна — Бачурний А.М. — 2026-09-23.xlsx';
    files.remember(older);
    files.remember(path);

    // antd stacks notifications, so an older one's button must still open its own file.
    await expect(files.open(older)).resolves.toEqual({ status: 'OPENED' });
  });

  it('shows the file in its folder when the system will not open it', async () => {
    const revealFile = vi.fn();
    const files = createExportedFiles(
      access({ openFile: async () => 'no application registered for .xlsx', revealFile }),
    );
    files.remember(path);

    await expect(files.open(path)).resolves.toEqual({ status: 'REVEALED' });
    expect(revealFile).toHaveBeenCalledWith(path);
  });

  it('refuses a file that has been moved or deleted since the export', async () => {
    const revealFile = vi.fn();
    const files = createExportedFiles(access({ fileExists: () => false, revealFile }));
    files.remember(path);

    await expect(files.open(path)).resolves.toEqual({
      status: 'REFUSED',
      message: expect.any(String),
    });
    expect(revealFile).not.toHaveBeenCalled();
  });
});
