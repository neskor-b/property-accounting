import { describe, expect, it } from 'vitest';
import type { PublicError, Result } from '../../src/shared/contracts';
import {
  invokeAccountingApi,
  publicErrorOf,
  RendererError,
} from '../../src/renderer/lib/invoke-accounting-api';

const refusal: PublicError = { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' };

describe('invokeAccountingApi', () => {
  it('розгортає успішний результат', async () => {
    const value = await invokeAccountingApi(
      async (): Promise<Result<number>> => ({ ok: true, value: 42 }),
      'запасне повідомлення',
    );
    expect(value).toBe(42);
  });

  it('кидає RendererError із публічною відмовою', async () => {
    await expect(
      invokeAccountingApi(
        async (): Promise<Result<number>> => ({ ok: false, error: refusal }),
        'запасне повідомлення',
      ),
    ).rejects.toMatchObject({ publicError: refusal, message: 'Сховище недоступне' });
  });

  it('перетворює несподіваний виняток на INTERNAL_ERROR із запасним повідомленням', async () => {
    await expect(
      invokeAccountingApi(async () => {
        throw new TypeError('bridge is gone');
      }, 'Не вдалося завантажити журнал'),
    ).rejects.toMatchObject({
      publicError: { code: 'INTERNAL_ERROR', message: 'Не вдалося завантажити журнал' },
    });
  });

  it('не загортає повторно власну помилку', async () => {
    const thrown = new RendererError(refusal);
    await expect(
      invokeAccountingApi(async () => {
        throw thrown;
      }, 'запасне повідомлення'),
    ).rejects.toBe(thrown);
  });
});

describe('publicErrorOf', () => {
  it('null для відсутньої помилки', () => {
    expect(publicErrorOf(null, 'запасне повідомлення')).toBeNull();
  });

  it('віддає публічну відмову RendererError як є', () => {
    expect(publicErrorOf(new RendererError(refusal), 'запасне повідомлення')).toEqual(refusal);
  });

  it('чужа помилка стає INTERNAL_ERROR із запасним повідомленням', () => {
    expect(publicErrorOf(new Error('boom'), 'Не вдалося зберегти')).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Не вдалося зберегти',
    });
  });
});
