import type { PublicError, Result } from '../../shared/contracts';

/**
 * Типізована помилка виклику `window.accountingApi`. Одна на весь рендерер:
 * шість фіч мали дослівну копію цього класу, і жодна не залежала від того,
 * чия саме копія прилетіла — вони читали лише `publicError`.
 */
export class RendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'RendererError';
  }
}

/**
 * Перетворює `Result` межі IPC на значення або кинуту `RendererError`, щоб
 * TanStack Query бачила звичайну відмову проміса. `failureMessage` описує сам
 * виклик і показується лише тоді, коли до нас дійшов виняток без публічної
 * відмови — тобто збій самого мосту, а не відмова застосунку.
 */
export async function invokeAccountingApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new RendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof RendererError) {
      throw error;
    }
    throw new RendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

/**
 * Дістає з помилки мутації публічну відмову, щоб екран поставив її біля поля,
 * яке її виправляє (§9). Чужа помилка отримує стабільний код і запасне
 * повідомлення виклику.
 */
export function publicErrorOf(
  error: unknown,
  failureMessage: string,
): PublicError | null {
  if (error === null || error === undefined) {
    return null;
  }
  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: failureMessage };
}

/**
 * Готує зміст toast-повідомлення: дія лишається коротким заголовком, а публічна
 * причина — описом. Якщо міст уже повернув лише запасний текст, не дублюємо його.
 */
export function failureNotification(error: unknown, failureMessage: string) {
  const description = publicErrorOf(error, failureMessage)?.message ?? failureMessage;
  return {
    message: failureMessage,
    description: description === failureMessage ? undefined : description,
  };
}
