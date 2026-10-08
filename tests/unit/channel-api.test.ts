import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAccountingApi, type InvokeIpc } from '../../src/preload/accounting-api';
import { defineChannel } from '../../src/shared/ipc/channel';

const fixtureChannels = {
  fixture: {
    getCard: defineChannel<{ readonly id: string }>()({
      name: 'accounting:fixture:get-card',
      request: z.strictObject({ id: z.string() }),
    }),
    list: defineChannel<readonly string[]>()({
      name: 'accounting:fixture:list',
      request: z.undefined(),
    }),
  },
} as const;

function createFixtureApi() {
  const invoke = vi.fn<InvokeIpc>(async () => ({ ok: true, value: undefined }));
  return { invoke, api: createAccountingApi(invoke, fixtureChannels) };
}

describe('generated channel API', () => {
  it('invokes the channel name with the request object unchanged', async () => {
    const { invoke, api } = createFixtureApi();
    const request = { id: 'a' };

    await api.fixture.getCard(request);

    expect(invoke).toHaveBeenCalledWith('accounting:fixture:get-card', request);
    expect(invoke.mock.calls[0]?.[1]).toBe(request);
  });

  it('invokes a no-request channel with undefined', async () => {
    const { invoke, api } = createFixtureApi();

    await api.fixture.list();

    expect(invoke).toHaveBeenCalledWith('accounting:fixture:list', undefined);
  });

  it('freezes every generated namespace', () => {
    const { api } = createFixtureApi();

    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.isFrozen(api.fixture)).toBe(true);
  });

  it('keeps the legacy namespaces next to the generated ones', () => {
    const { api } = createFixtureApi();

    expect(Object.keys(api)).toContain('inventory');
    expect(Object.keys(api)).toContain('fixture');
  });
});
