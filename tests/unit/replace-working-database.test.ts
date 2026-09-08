import { describe, expect, it, vi } from 'vitest';
import { ReplaceWorkingDatabase } from '../../src/application/use-cases/data/replace-working-database';
import type {
  DatabaseCandidate,
  DatabaseSnapshot,
  DatabaseSnapshotGateway,
  StructureCheckDto,
  WorkingDatabaseReplacement,
} from '../../src/application/ports/database-maintenance';

const candidate: DatabaseCandidate = { path: '/data/property-accounting.candidate.sqlite' };
const snapshot: DatabaseSnapshot = {
  path: '/tmp/snapshot/accounting.sqlite',
  directory: '/tmp/snapshot',
  byteLength: 4096,
};
const healthy: StructureCheckDto = { pages: { status: 'OK' }, references: { status: 'OK' } };
const corrupt: StructureCheckDto = {
  pages: { status: 'CORRUPT', problems: ['page 7 is malformed'] },
  references: { status: 'OK' },
};
const emergencyPath = '/data/property-accounting-before-replacement-2026-09-08.pabak';

function replacementWith(
  replacementOverrides: Partial<WorkingDatabaseReplacement> = {},
  snapshotOverrides: Partial<DatabaseSnapshotGateway> = {},
) {
  const replacement: WorkingDatabaseReplacement = {
    prepareCandidate: vi.fn(async () => ({ ok: true as const, value: candidate })),
    verifyCandidate: vi.fn(async () => ({ ok: true as const, value: healthy })),
    emergencyCopyPath: vi.fn(() => emergencyPath),
    swapWorkingDatabase: vi.fn(async () => ({ ok: true as const, value: null })),
    discardCandidate: vi.fn(async () => undefined),
    ...replacementOverrides,
  };
  const snapshots: DatabaseSnapshotGateway = {
    createSnapshot: vi.fn(async () => ({ ok: true as const, value: snapshot })),
    verifySnapshot: vi.fn(async () => ({ ok: true as const, value: healthy })),
    sealSnapshot: vi.fn(async () => ({
      ok: true as const,
      value: {
        path: emergencyPath,
        byteLength: 4200,
        createdAt: '2026-09-08T09:00:00.000Z',
        schemaStamp: 2,
      },
    })),
    discardSnapshot: vi.fn(async () => undefined),
    ...snapshotOverrides,
  };
  return { replacement, snapshots, replace: new ReplaceWorkingDatabase(replacement, snapshots) };
}

describe('ReplaceWorkingDatabase', () => {
  it('replaces the working database from a backup container and reports the emergency copy', async () => {
    const { replacement, replace } = replacementWith();

    const result = await replace.execute({
      source: { kind: 'BACKUP_CONTAINER', containerPath: '/home/копія.pabak' },
    });

    expect(result).toEqual({
      ok: true,
      value: { emergencyCopy: { path: emergencyPath, structure: 'VERIFIED' } },
    });
    expect(replacement.prepareCandidate).toHaveBeenCalledWith({
      kind: 'BACKUP_CONTAINER',
      containerPath: '/home/копія.pabak',
    });
    expect(replacement.swapWorkingDatabase).toHaveBeenCalledWith(candidate);
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('creates an empty database through the same order', async () => {
    const { replacement, replace } = replacementWith();

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({ ok: true });
    expect(replacement.prepareCandidate).toHaveBeenCalledWith({ kind: 'EMPTY_DATABASE' });
  });

  it('refuses a corrupt candidate and never touches the working database', async () => {
    const { replacement, snapshots, replace } = replacementWith({
      verifyCandidate: vi.fn(async () => ({ ok: true as const, value: corrupt })),
    });

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'REPLACEMENT_CANDIDATE_CORRUPT', problems: ['page 7 is malformed'] },
    });
    expect(snapshots.createSnapshot).not.toHaveBeenCalled();
    expect(replacement.swapWorkingDatabase).not.toHaveBeenCalled();
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('seals the emergency copy even when the current database is corrupt', async () => {
    const { replacement, snapshots, replace } = replacementWith(
      {},
      { verifySnapshot: vi.fn(async () => ({ ok: true as const, value: corrupt })) },
    );

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toEqual({
      ok: true,
      value: { emergencyCopy: { path: emergencyPath, structure: 'CORRUPT' } },
    });
    expect(snapshots.sealSnapshot).toHaveBeenCalledWith({
      snapshot,
      destinationPath: emergencyPath,
    });
    expect(replacement.swapWorkingDatabase).toHaveBeenCalledWith(candidate);
  });

  it('stops before the swap when the emergency copy cannot be sealed', async () => {
    const { replacement, snapshots, replace } = replacementWith(
      {},
      {
        sealSnapshot: vi.fn(async () => ({
          ok: false as const,
          error: {
            code: 'BACKUP_DESTINATION_UNWRITABLE' as const,
            message: 'Не вдалося записати копію',
          },
        })),
      },
    );

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({ ok: false, error: { code: 'EMERGENCY_COPY_FAILED' } });
    expect(replacement.swapWorkingDatabase).not.toHaveBeenCalled();
    expect(snapshots.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('passes an interrupted swap through and still discards the candidate', async () => {
    const failure = {
      ok: false as const,
      error: {
        code: 'REPLACEMENT_INTERRUPTED' as const,
        message: 'Заміну не виконано, дані лишились без змін',
      },
    };
    const { replacement, replace } = replacementWith({
      swapWorkingDatabase: vi.fn(async () => failure),
    });

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toEqual(failure);
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('never discards a candidate that was never prepared', async () => {
    const { replacement, replace } = replacementWith({
      prepareCandidate: vi.fn(async () => ({
        ok: false as const,
        error: {
          code: 'RESTORE_NOT_A_BACKUP' as const,
          message: 'Це не файл резервної копії обліку майна',
        },
      })),
    });

    const result = await replace.execute({
      source: { kind: 'BACKUP_CONTAINER', containerPath: '/home/лист.pdf' },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_NOT_A_BACKUP' } });
    expect(replacement.verifyCandidate).not.toHaveBeenCalled();
    expect(replacement.discardCandidate).not.toHaveBeenCalled();
  });
});
