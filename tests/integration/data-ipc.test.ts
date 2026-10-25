import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ok } from '../../src/domain/result';
import type { Handle } from '../../src/main/ipc/handle';
import { registerDataIpc, type DataModule } from '../../src/main/modules/data';
import { dataChannels } from '../../src/shared/data/contract';

type Handler = (request: unknown) => Promise<unknown>;
const handlers = new Map<string, Handler>();
const handle = ((channel: { name: string }, handler: Handler) => {
  handlers.set(channel.name, handler);
}) as unknown as Handle;

const calls: string[] = [];
const chooseBackupSource = vi.fn<() => Promise<string | null>>();
const chooseBackupDestination = vi.fn<(suggested: string | null) => Promise<string | null>>();
const replaceWorkingDatabase = vi.fn(async () => ok({ emergencyCopy: null }));
const userRecordPresence = vi.fn(async () => ok({ hasUserRecords: true }));
const createBackup = vi.fn(async () =>
  ok({ path: '/копії/a.pabak', byteLength: 1, createdAt: 't', schemaStamp: 1 }),
);

function invoke(channel: { name: string }, request: unknown) {
  return handlers.get(channel.name)?.(request);
}

beforeEach(() => {
  handlers.clear();
  calls.length = 0;
  vi.clearAllMocks();
  chooseBackupSource.mockImplementation(async () => {
    calls.push('source');
    return '/джерело.pabak';
  });
  chooseBackupDestination.mockImplementation(async () => {
    calls.push('destination');
    return '/копії/аварійна.pabak';
  });
  registerDataIpc(handle, {
    commands: { createBackup, replaceWorkingDatabase, rebuildBalances: vi.fn() },
    queries: {
      checkIntegrity: vi.fn(),
      databaseLocation: () => ({ path: '/db' }),
      userRecordPresence,
    },
    desktop: {
      chooseBackupSource,
      chooseBackupDestination,
      reveal: vi.fn(),
      relaunch: vi.fn(),
    },
  } as unknown as DataModule);
});

describe('data IPC backup choices', () => {
  it('restore with a copy asks for the source first, then the copy place', async () => {
    await invoke(dataChannels.restoreBackup, { createBackup: true, suggestedDirectory: '/копії' });

    expect(calls).toEqual(['source', 'destination']);
    expect(chooseBackupDestination).toHaveBeenCalledWith('/копії');
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: '/джерело.pabak',
        emergencyCopyDestinationPath: '/копії/аварійна.pabak',
      },
    });
  });

  it('restore without a copy never opens the copy dialog', async () => {
    await invoke(dataChannels.restoreBackup, { createBackup: false, suggestedDirectory: null });

    expect(chooseBackupDestination).not.toHaveBeenCalled();
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: '/джерело.pabak',
        emergencyCopyDestinationPath: null,
      },
    });
  });

  it('cancelling the source or the copy place replaces nothing', async () => {
    chooseBackupSource.mockResolvedValueOnce(null);
    await expect(
      invoke(dataChannels.restoreBackup, { createBackup: true, suggestedDirectory: null }),
    ).resolves.toEqual(ok({ status: 'CANCELLED' }));

    chooseBackupDestination.mockResolvedValueOnce(null);
    await expect(
      invoke(dataChannels.restoreBackup, { createBackup: true, suggestedDirectory: null }),
    ).resolves.toEqual(ok({ status: 'CANCELLED' }));
    expect(replaceWorkingDatabase).not.toHaveBeenCalled();
  });

  it('create-backup passes the suggested folder to the dialog', async () => {
    await invoke(dataChannels.createBackup, { suggestedDirectory: '/копії' });
    expect(chooseBackupDestination).toHaveBeenCalledWith('/копії');
  });

  it('create-database with a copy passes the suggested folder to the dialog', async () => {
    await invoke(dataChannels.createDatabase, { createBackup: true, suggestedDirectory: '/копії' });
    expect(chooseBackupDestination).toHaveBeenCalledWith('/копії');
  });
});

describe('data IPC user record presence', () => {
  it('passes the presence answer through unchanged', async () => {
    await expect(invoke(dataChannels.getUserRecordPresence, undefined)).resolves.toEqual(
      ok({ hasUserRecords: true }),
    );
  });
});

describe('data channel schemas', () => {
  it('reject unknown keys', () => {
    expect(
      dataChannels.restoreBackup.request.safeParse({
        createBackup: true,
        suggestedDirectory: null,
        extra: 1,
      }).success,
    ).toBe(false);
    expect(
      dataChannels.createBackup.request.safeParse({ suggestedDirectory: null, extra: 1 }).success,
    ).toBe(false);
  });
});
