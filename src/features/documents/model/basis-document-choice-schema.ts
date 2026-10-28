import { z } from 'zod';

/**
 * Validates the renderer's string-valued choice contract. RHF may leave an undefined scalar after
 * replacing a registered parent record; only that lifecycle blank becomes an empty choice.
 */
export const basisDocumentChoiceSchema = z.preprocess(
  (choice: Record<string, string>) => {
    if (typeof choice !== 'object' || choice === null || Array.isArray(choice)) return choice;
    return Object.fromEntries(
      Object.entries(choice).map(([id, value]) => [id, value === undefined ? '' : value]),
    );
  },
  z.record(z.string(), z.string({ error: 'Оберіть документ зі списку' }), {
    error: 'Оберіть документи зі списку',
  }),
);
