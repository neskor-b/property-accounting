import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { err, ok, type Result } from '../../domain/result';

export const BACKUP_FORMAT = 'property-accounting-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_FILE_EXTENSION = 'pabak';

/**
 * The header is read only from a bounded prefix: a foreign file with no line
 * break must not make the application read itself in full.
 */
const MAXIMUM_HEADER_BYTES = 8 * 1024;
const HEADER_TERMINATOR = 0x0a;

const backupHeaderSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().positive(),
  schemaStamp: z.number().int().nonnegative(),
  createdAt: z.string().min(1),
  byteLength: z.number().int().nonnegative(),
  checksum: z.strictObject({
    algorithm: z.literal('sha256'),
    value: z.string().regex(/^[0-9a-f]{64}$/),
  }),
});

export type BackupHeader = z.infer<typeof backupHeaderSchema>;

export type BackupDecodeFailure =
  | { readonly reason: 'NOT_A_BACKUP' }
  | { readonly reason: 'FORMAT_TOO_NEW'; readonly formatVersion: number }
  | { readonly reason: 'CHECKSUM_MISMATCH' }
  | { readonly reason: 'SCHEMA_MISMATCH'; readonly schemaStamp: number };

function checksumOf(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

function readHeader(candidate: Buffer): BackupHeader | null {
  try {
    const parsed = backupHeaderSchema.safeParse(JSON.parse(candidate.toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function encodeBackupContainer(input: {
  readonly schemaStamp: number;
  readonly createdAt: string;
  readonly body: Buffer;
}): Buffer {
  const header: BackupHeader = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaStamp: input.schemaStamp,
    createdAt: input.createdAt,
    byteLength: input.body.byteLength,
    checksum: { algorithm: 'sha256', value: checksumOf(input.body) },
  };
  return Buffer.concat([Buffer.from(`${JSON.stringify(header)}\n`, 'utf8'), input.body]);
}

/**
 * The order of checks is deliberate: first "is this our file at all", then "can
 * this version of the application read it", then body integrity, and only then
 * schema compatibility. This way a failure always names the first real cause.
 */
export function decodeBackupContainer(
  container: Buffer,
  expected: { readonly supportsSchemaStamp: (stamp: number) => boolean },
): Result<{ readonly header: BackupHeader; readonly body: Buffer }, BackupDecodeFailure> {
  const terminator = container
    .subarray(0, Math.min(container.byteLength, MAXIMUM_HEADER_BYTES))
    .indexOf(HEADER_TERMINATOR);
  if (terminator < 0) {
    return err({ reason: 'NOT_A_BACKUP' });
  }

  const header = readHeader(container.subarray(0, terminator));
  if (header === null) {
    return err({ reason: 'NOT_A_BACKUP' });
  }
  if (header.formatVersion > BACKUP_FORMAT_VERSION) {
    return err({ reason: 'FORMAT_TOO_NEW', formatVersion: header.formatVersion });
  }

  const body = container.subarray(terminator + 1);
  if (body.byteLength !== header.byteLength || checksumOf(body) !== header.checksum.value) {
    return err({ reason: 'CHECKSUM_MISMATCH' });
  }
  if (!expected.supportsSchemaStamp(header.schemaStamp)) {
    return err({ reason: 'SCHEMA_MISMATCH', schemaStamp: header.schemaStamp });
  }

  return ok({ header, body });
}

/** The date in the name is the only memory of a copy the application keeps (decision 79). */
export function defaultBackupFileName(now: Date): string {
  return `property-accounting-${now.toISOString().slice(0, 10)}.${BACKUP_FILE_EXTENSION}`;
}

/**
 * The save dialog's initial path: the suggested folder when it is a non-empty
 * absolute path of an existing directory, otherwise the documents folder.
 */
export function backupDialogDefaultPath(input: {
  readonly suggestedDirectory: string | null;
  readonly documentsDirectory: string;
  readonly now: Date;
}): string {
  const { suggestedDirectory } = input;
  const directory =
    suggestedDirectory !== null &&
    suggestedDirectory !== '' &&
    isAbsolute(suggestedDirectory) &&
    isDirectory(suggestedDirectory)
      ? suggestedDirectory
      : input.documentsDirectory;
  return join(directory, defaultBackupFileName(input.now));
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
