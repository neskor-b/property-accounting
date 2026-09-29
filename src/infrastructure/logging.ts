import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import type { PublicErrorCode } from '../shared/contracts';
import type { IpcChannel } from '../shared/ipc/channels';

const MAXIMUM_LOG_SIZE_BYTES = 5 * 1024 * 1024;
const RETAINED_LOG_FILE_COUNT = 3;
const LOG_FILE_NAME = 'accounting.log';

export type DiagnosticsError = {
  readonly code: PublicErrorCode;
  readonly module: IpcChannel | 'startup:opened-copies';
  readonly error: unknown;
};

export interface DiagnosticsLogger {
  error(input: DiagnosticsError): void;
}

type CreateDiagnosticsLoggerInput = {
  readonly directory: string;
  readonly now?: () => Date;
};

const stackZones = [
  { marker: '/src/main/', name: 'main' },
  { marker: '/src/application/', name: 'application' },
  { marker: '/src/infrastructure/', name: 'infrastructure' },
  { marker: '/src/domain/', name: 'domain' },
  { marker: '/src/shared/', name: 'shared' },
  { marker: '/src/preload/', name: 'preload' },
  { marker: '/tests/', name: 'tests' },
] as const;

function safeStackZone(framePath: string): string | undefined {
  const normalizedPath = framePath.replaceAll('\\', '/');
  const sourceZone = stackZones.find(({ marker }) =>
    normalizedPath.includes(marker),
  );
  if (sourceZone) {
    return sourceZone.name;
  }
  return normalizedPath.endsWith('/main.js') ? 'main' : undefined;
}

function stackFrames(error: unknown): readonly string[] {
  if (!(error instanceof Error) || !error.stack) {
    return [];
  }
  for (const frame of error.stack.split('\n').slice(1)) {
    const match = frame.match(
      /(?:\(|\s)([^()]+\.[cm]?[jt]sx?):(\d+):(\d+)\)?$/,
    );
    if (match) {
      const zone = safeStackZone(match[1]);
      if (zone) {
        return [`${zone}:${match[2]}:${match[3]}`];
      }
    }
  }
  return [];
}

function rotateIfRequired(logPath: string, appendedBytes: number): void {
  if (
    !existsSync(logPath) ||
    statSync(logPath).size + appendedBytes < MAXIMUM_LOG_SIZE_BYTES
  ) {
    return;
  }

  const oldestRotation = `${logPath}.${RETAINED_LOG_FILE_COUNT - 1}`;
  rmSync(oldestRotation, { force: true });
  for (let index = RETAINED_LOG_FILE_COUNT - 2; index >= 1; index -= 1) {
    const source = `${logPath}.${index}`;
    if (existsSync(source)) {
      renameSync(source, `${logPath}.${index + 1}`);
    }
  }
  renameSync(logPath, `${logPath}.1`);
}

export function createDiagnosticsLogger(
  input: CreateDiagnosticsLoggerInput,
): DiagnosticsLogger {
  const now = input.now ?? (() => new Date());
  const logPath = path.join(input.directory, LOG_FILE_NAME);

  return {
    error(diagnostic): void {
      try {
        mkdirSync(input.directory, { recursive: true });
        const serializedRecord = `${JSON.stringify({
          timestamp: now().toISOString(),
          severity: 'ERROR',
          code: diagnostic.code,
          module: diagnostic.module,
          stack: stackFrames(diagnostic.error),
        })}\n`;
        rotateIfRequired(logPath, Buffer.byteLength(serializedRecord));
        appendFileSync(logPath, serializedRecord, 'utf8');
      } catch {
        // A local diagnostic failure must not affect application behavior.
      }
    },
  };
}
