import { z } from 'zod';
import { parseQuantityMilli } from '../../../renderer/lib/utils';
import type { MovementPrimitive } from '../../../shared/schemas';

// The calendar itself is the backend's business (OPERATION_DATE_INVALID); the renderer only keeps
// obvious nonsense out of the request, exactly as the document and inventory forms do.
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

const operationLineSchema = z.strictObject({
  inventoryItemId: z.string(),
  quantity: z.string(),
});

export type OperationFormShape = {
  readonly primitive: MovementPrimitive | null;
};

/**
 * Примітив вирішує, які поля обов'язкові (§3.2), тож схема будується з нього, а
 * не перевіряє всі чотири тримачі однаково. `null` — тип операції ще не обрано:
 * форма валідна рівно настільки, наскільки її можна заповнити без типу.
 */
export function buildOperationFormSchema(shape: OperationFormShape) {
  return z
    .strictObject({
      operationTypeId: z.string().min(1, 'Оберіть тип операції'),
      operationDate: z.string().regex(isoDatePattern, 'Вкажіть дату у форматі РРРР-ММ-ДД'),
      // Обов'язковість підстави вирішує тип операції в момент проведення (§6.2), тож схема
      // не дублює цю перевірку — форма лише показує підказку.
      documentId: z.string(),
      note: z.string(),
      sourceLocationId: z.string(),
      sourcePersonId: z.string(),
      destinationLocationId: z.string(),
      destinationPersonId: z.string(),
      lines: z.array(operationLineSchema).min(1, 'Операція має містити щонайменше один рядок майна'),
    })
    .superRefine((values, context) => {
      // Поля, яких примітив не має, схема не читає взагалі: жодна з цих гілок не торкається
      // значення сторони, що не існує для обраного примітиву.
      if (shape.primitive === 'TRANSFER' || shape.primitive === 'OUTGOING') {
        if (values.sourceLocationId === '') {
          context.addIssue({
            code: 'custom',
            path: ['sourceLocationId'],
            message: 'Вкажіть, звідки вибуває майно',
          });
        }
      }

      if (shape.primitive === 'INCOMING' || shape.primitive === 'TRANSFER') {
        if (values.destinationLocationId === '') {
          context.addIssue({
            code: 'custom',
            path: ['destinationLocationId'],
            message: 'Вкажіть, куди надходить майно',
          });
        }
      }

      // Авторитетна відмова (`SAME_ENDPOINT`) лишається за бекендом (§4.5); ця перевірка лише
      // дає швидкий відгук, коли обидва тримачі вже заповнені однаково — місце і особа.
      if (
        shape.primitive === 'TRANSFER' &&
        values.sourceLocationId !== '' &&
        values.destinationLocationId !== '' &&
        values.sourceLocationId === values.destinationLocationId &&
        values.sourcePersonId === values.destinationPersonId
      ) {
        context.addIssue({
          code: 'custom',
          path: ['sourceLocationId'],
          message: 'Початкова й кінцева сторони руху збігаються',
        });
      }

      const seenInventoryItemIds = new Set<string>();
      values.lines.forEach((line, index) => {
        if (line.inventoryItemId === '') {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'inventoryItemId'],
            message: 'Оберіть інвентарний номер',
          });
        } else if (seenInventoryItemIds.has(line.inventoryItemId)) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'inventoryItemId'],
            message: 'Інвентарний номер уже є в операції',
          });
        } else {
          seenInventoryItemIds.add(line.inventoryItemId);
        }

        const quantityMilli = parseQuantityMilli(line.quantity);
        if (quantityMilli === null) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'quantity'],
            message: 'Вкажіть кількість числом, не більш як з трьома знаками після коми',
          });
          return;
        }
        if (quantityMilli <= 0) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'quantity'],
            message: 'Кількість має бути більшою за нуль',
          });
        }
      });
    });
}

export type OperationFormSchema = ReturnType<typeof buildOperationFormSchema>;

export type OperationFormInput = z.input<OperationFormSchema>;

export type OperationFormValues = z.output<OperationFormSchema>;

export function emptyOperationForm(today: string, operationTypeId = ''): OperationFormInput {
  return {
    operationTypeId,
    operationDate: today,
    documentId: '',
    note: '',
    sourceLocationId: '',
    sourcePersonId: '',
    destinationLocationId: '',
    destinationPersonId: '',
    lines: [{ inventoryItemId: '', quantity: '' }],
  };
}
