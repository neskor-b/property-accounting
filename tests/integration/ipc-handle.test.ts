import { describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { err, ok } from '../../src/domain/result';
import { createHandle } from '../../src/main/ipc/handle';
import type { IpcHandler } from '../../src/main/ipc/secure-handler';
import { defineChannel } from '../../src/shared/ipc/channel';

const renameChannel = defineChannel<{ readonly id: string }>()({
  name: 'accounting:fixture:rename',
  request: z.strictObject({ id: z.string(), name: z.string() }),
});

function setUp(input: { readonly trusted: boolean }) {
  const handlers = new Map<string, IpcHandler>();
  const diagnostics = { error: vi.fn() };
  const handle = createHandle({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    isTrustedSender: () => input.trusted,
    diagnostics,
  });
  const invoke = (request: unknown) => {
    const handler = handlers.get(renameChannel.name);
    if (!handler) {
      throw new Error('The channel was not registered');
    }
    return handler({} as IpcMainInvokeEvent, request);
  };
  return { handle, diagnostics, invoke };
}

describe('typed IPC handle', () => {
  it('refuses an untrusted sender before parsing', async () => {
    const { handle, invoke } = setUp({ trusted: false });
    const handler = vi.fn(async () => ok({ id: 'a' }));
    handle(renameChannel, handler);

    const result = await invoke({ id: 'a', name: 'B', extra: true });

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'UNAUTHORIZED_IPC_SENDER' }),
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('refuses an extra field as INVALID_REQUEST', async () => {
    const { handle, invoke } = setUp({ trusted: true });
    const handler = vi.fn(async () => ok({ id: 'a' }));
    handle(renameChannel, handler);

    const result = await invoke({ id: 'a', name: 'B', extra: true });

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'INVALID_REQUEST' }),
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('passes the parsed request and returns the value', async () => {
    const { handle, invoke } = setUp({ trusted: true });
    const handler = vi.fn(async (request: { id: string; name: string }) => ok({ id: request.id }));
    handle(renameChannel, handler);

    const result = await invoke({ id: 'a', name: 'B' });

    expect(handler).toHaveBeenCalledWith({ id: 'a', name: 'B' });
    expect(result).toEqual({ ok: true, value: { id: 'a' } });
  });

  it('passes a typed failure through publicResult', async () => {
    const { handle, diagnostics, invoke } = setUp({ trusted: true });
    handle(renameChannel, async () =>
      err({ code: 'REFERENCE_INACTIVE', message: 'Значення неактивне' }),
    );

    const result = await invoke({ id: 'a', name: 'B' });

    expect(result).toEqual({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', message: 'Значення неактивне' },
    });
    expect(diagnostics.error).not.toHaveBeenCalled();
  });

  it('reports a thrown TypeError as INTERNAL_ERROR and records it', async () => {
    const { handle, diagnostics, invoke } = setUp({ trusted: true });
    const bug = new TypeError('bug');
    handle(renameChannel, async () => {
      throw bug;
    });

    const result = await invoke({ id: 'a', name: 'B' });

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'INTERNAL_ERROR' }),
    });
    expect(diagnostics.error).toHaveBeenCalledTimes(1);
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'INTERNAL_ERROR',
      module: 'accounting:fixture:rename',
      error: bug,
    });
  });
});
