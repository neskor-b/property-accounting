import { describe, expect, it, vi } from 'vitest';
import { CreateBackup } from '../../src/application/data/create-backup';
import type { DatabaseSnapshot, DatabaseSnapshotGateway } from '../../src/application/data/ports';
import type { StructureCheckDto } from '../../src/shared/data/contract';

const snapshot: DatabaseSnapshot = {
  path: '/tmp/snapshot/accounting.sqlite',
  directory: '/tmp/snapshot',
  byteLength: 4096,
};

const healthy: StructureCheckDto = {
  pages: { status: 'OK' },
  references: { status: 'OK' },
};

const receipt = {
  path: '/home/копія.pabak',
  byteLength: 4200,
  createdAt: '2026-09-07T09:00:00.000Z',
  schemaStamp: 2,
};

function gatewayWith(overrides: Partial<DatabaseSnapshotGateway> = {}) {
  const gateway: DatabaseSnapshotGateway = {
    createSnapshot: vi.fn(async () => ({ ok: true as const, value: snapshot })),
    verifySnapshot: vi.fn(async () => ({ ok: true as const, value: healthy })),
    sealSnapshot: vi.fn(async () => ({ ok: true as const, value: receipt })),
    discardSnapshot: vi.fn(async () => undefined),
    ...overrides,
  };
  return { gateway, backup: new CreateBackup(gateway) };
}

describe('CreateBackup', () => {
  it('seals a verified snapshot and always discards the temporary copy', async () => {
    const { gateway, backup } = gatewayWith();

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toEqual({ ok: true, value: receipt });
    expect(gateway.sealSnapshot).toHaveBeenCalledWith({
      snapshot,
      destinationPath: '/home/копія.pabak',
    });
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('refuses to seal a snapshot with corrupt pages', async () => {
    const { gateway, backup } = gatewayWith({
      verifySnapshot: vi.fn(async () => ({
        ok: true as const,
        value: {
          pages: { status: 'CORRUPT' as const, problems: ['row 4 missing from index'] },
          references: { status: 'OK' as const },
        },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BACKUP_SNAPSHOT_CORRUPT', problems: ['row 4 missing from index'] },
    });
    expect(gateway.sealSnapshot).not.toHaveBeenCalled();
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('refuses to seal a snapshot with broken references', async () => {
    const { gateway, backup } = gatewayWith({
      verifySnapshot: vi.fn(async () => ({
        ok: true as const,
        value: {
          pages: { status: 'OK' as const },
          references: {
            status: 'VIOLATED' as const,
            problems: [
              { table: 'operation_lines', rowId: 7, parentTable: 'operations', constraintIndex: 0 },
            ],
            hasMore: false,
          },
        },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({ ok: false, error: { code: 'BACKUP_SNAPSHOT_CORRUPT' } });
    expect(gateway.sealSnapshot).not.toHaveBeenCalled();
  });

  it('passes a sealing failure through and still discards the snapshot', async () => {
    const failure = {
      ok: false as const,
      error: {
        code: 'BACKUP_DESTINATION_UNWRITABLE' as const,
        message: 'Не вдалося записати копію в обрану теку',
      },
    };
    const { gateway, backup } = gatewayWith({ sealSnapshot: vi.fn(async () => failure) });

    const result = await backup.execute({ destinationPath: '/readonly/копія.pabak' });

    expect(result).toEqual(failure);
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('never discards a snapshot that was never created', async () => {
    const { gateway, backup } = gatewayWith({
      createSnapshot: vi.fn(async () => ({
        ok: false as const,
        error: {
          code: 'STORAGE_FAILURE' as const,
          message: 'Не вдалося виконати операцію з даними',
        },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    expect(gateway.verifySnapshot).not.toHaveBeenCalled();
    expect(gateway.discardSnapshot).not.toHaveBeenCalled();
  });
});
