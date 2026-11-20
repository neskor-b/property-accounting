import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../src/domain/result';
import type { Handle } from '../../src/main/ipc/handle';
import { registerDataMergeIpc, type DataMergeModule } from '../../src/main/modules/data-merge';
import { dataMergeChannels, mergeApplyRequestSchema } from '../../src/shared/data-merge/contract';

type Handler = (request: unknown) => Promise<unknown>;
const handlers = new Map<string, Handler>();
const handle = ((channel: { name: string }, handler: Handler) => {
  handlers.set(channel.name, handler);
}) as unknown as Handle;

const chooseMergeSources = vi.fn<() => Promise<readonly string[] | null>>();
const analyze = vi.fn();
const merge = vi.fn();

function invoke(channel: { name: string }, request?: unknown) {
  return handlers.get(channel.name)?.(request);
}

const analysis = { sources: [], conflicts: [], warnings: [], nothingNew: true };
const receipt = {
  added: 1,
  replaced: 0,
  aliased: 0,
  identical: 0,
  warnings: [],
  balances: null,
};

beforeEach(() => {
  handlers.clear();
  vi.clearAllMocks();
  analyze.mockResolvedValue(ok(analysis));
  merge.mockResolvedValue(ok(receipt));
  registerDataMergeIpc(handle, {
    analyze: { execute: analyze },
    merge: { execute: merge },
    desktop: { chooseMergeSources },
  } as unknown as DataMergeModule);
});

describe('data-merge IPC', () => {
  it('pick-sources opens the dialog and returns CANCELLED on null', async () => {
    chooseMergeSources.mockResolvedValue(null);

    const outcome = await invoke(dataMergeChannels.pickSources);

    expect(outcome).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(analyze).not.toHaveBeenCalled();
  });

  it('pick-sources analyses exactly the files the dialog returned', async () => {
    chooseMergeSources.mockResolvedValue(['/копії/a.pabak', '/копії/b.pabak']);

    const outcome = await invoke(dataMergeChannels.pickSources);

    expect(analyze).toHaveBeenCalledWith({ paths: ['/копії/a.pabak', '/копії/b.pabak'] });
    expect(outcome).toEqual({ ok: true, value: { status: 'ANALYSED', analysis } });
  });

  it('pick-sources passes a failed analysis through untouched', async () => {
    chooseMergeSources.mockResolvedValue(['/копії/a.pabak']);
    const failure = {
      code: 'MERGE_SOURCE_INVALID',
      message: 'Файл «a.pabak» пошкоджено',
      path: '/копії/a.pabak',
    };
    analyze.mockResolvedValue(err(failure));

    expect(await invoke(dataMergeChannels.pickSources)).toEqual({ ok: false, error: failure });
  });

  it('apply hands the request to the merge and wraps the receipt', async () => {
    const request = {
      sources: [{ path: '/копії/a.pabak', checksum: 'a'.repeat(64) }],
      decisions: [],
    };

    const outcome = await invoke(dataMergeChannels.apply, request);

    expect(merge).toHaveBeenCalledWith(request);
    expect(outcome).toEqual({ ok: true, value: { status: 'MERGED', receipt } });
  });

  it('apply rejects unknown keys and a checksum of the wrong length', () => {
    const valid = { sources: [{ path: '/a.pabak', checksum: 'a'.repeat(64) }], decisions: [] };
    expect(mergeApplyRequestSchema.safeParse(valid).success).toBe(true);
    expect(mergeApplyRequestSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(
      mergeApplyRequestSchema.safeParse({
        ...valid,
        sources: [{ path: '/a.pabak', checksum: 'short' }],
      }).success,
    ).toBe(false);
    expect(mergeApplyRequestSchema.safeParse({ ...valid, sources: [] }).success).toBe(false);
    expect(
      mergeApplyRequestSchema.safeParse({
        ...valid,
        decisions: [{ kind: 'VERSION', conflictId: 'c', sourceId: 's', note: 'x' }],
      }).success,
    ).toBe(false);
    expect(
      mergeApplyRequestSchema.safeParse({
        ...valid,
        decisions: [{ kind: 'OVERWRITE_ALL', conflictId: 'c' }],
      }).success,
    ).toBe(false);
  });

  it('renderer never supplies paths for the dialog', () => {
    expect(dataMergeChannels.pickSources.request.safeParse(undefined).success).toBe(true);
    expect(
      dataMergeChannels.pickSources.request.safeParse({ paths: ['/etc/passwd'] }).success,
    ).toBe(false);
  });
});
