import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT_VERSION,
  decodeBackupContainer,
  defaultBackupFileName,
  encodeBackupContainer,
} from '../../src/infrastructure/backup/backup-container';

const body = Buffer.from('SQLite format 3  payload', 'utf8');
const createdAt = '2026-09-07T09:00:00.000Z';

function container(): Buffer {
  return encodeBackupContainer({ schemaStamp: 2, createdAt, body });
}

describe('backup container', () => {
  it('round-trips the body and the header', () => {
    const decoded = decodeBackupContainer(container(), { schemaStamp: 2 });

    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.body.equals(body)).toBe(true);
    expect(decoded.value.header).toMatchObject({
      format: 'property-accounting-backup',
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaStamp: 2,
      createdAt,
      byteLength: body.byteLength,
    });
  });

  it('refuses a file that is not a backup', () => {
    expect(
      decodeBackupContainer(Buffer.from('що завгодно', 'utf8'), { schemaStamp: 2 }),
    ).toEqual({ ok: false, error: { reason: 'NOT_A_BACKUP' } });
  });

  it('refuses a container whose format is newer than this application', () => {
    const original = container();
    const terminator = original.indexOf(0x0a);
    const header = JSON.parse(original.subarray(0, terminator).toString('utf8'));
    const newer = Buffer.concat([
      Buffer.from(
        `${JSON.stringify({ ...header, formatVersion: BACKUP_FORMAT_VERSION + 1 })}\n`,
        'utf8',
      ),
      body,
    ]);

    expect(decodeBackupContainer(newer, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'FORMAT_TOO_NEW', formatVersion: BACKUP_FORMAT_VERSION + 1 },
    });
  });

  it('refuses a truncated body', () => {
    const whole = container();

    expect(
      decodeBackupContainer(whole.subarray(0, whole.byteLength - 4), { schemaStamp: 2 }),
    ).toEqual({ ok: false, error: { reason: 'CHECKSUM_MISMATCH' } });
  });

  it('refuses a body edited after the checksum was written', () => {
    const edited = Buffer.from(container());
    edited[edited.byteLength - 1] ^= 0xff;

    expect(decodeBackupContainer(edited, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'CHECKSUM_MISMATCH' },
    });
  });

  it('refuses a backup made against another schema', () => {
    expect(decodeBackupContainer(container(), { schemaStamp: 3 })).toEqual({
      ok: false,
      error: { reason: 'SCHEMA_MISMATCH', schemaStamp: 2 },
    });
  });

  it('refuses a header longer than the bounded prefix', () => {
    const oversized = Buffer.concat([
      Buffer.from(' '.repeat(9 * 1024), 'utf8'),
      container(),
    ]);

    expect(decodeBackupContainer(oversized, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'NOT_A_BACKUP' },
    });
  });
});

describe('default backup file name', () => {
  it('carries the date of the copy', () => {
    expect(defaultBackupFileName(new Date('2026-09-07T21:30:00.000Z')))
      .toBe('property-accounting-2026-09-07.pabak');
  });
});
