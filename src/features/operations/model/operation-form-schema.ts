import { z } from 'zod';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import type { MovementPrimitive } from '../../../shared/schemas';
import {
  changesServiceState,
  hasDestinationFields,
  lineLaunch,
  takesFromSource,
  UNSELECTED_SHARE,
} from './mechanism-sides';
import { shareValue } from './share-key';

// The calendar itself is the backend's business (OPERATION_DATE_INVALID); the renderer only keeps
// obvious nonsense out of the request, exactly as the document and inventory forms do.
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

// `serviceOperationId` — запуск частки джерела; `''` — частка на зберіганні або ще не обрана.
const operationLineSchema = z.strictObject({
  inventoryItemId: z.string(),
  serviceOperationId: z.string(),
  quantity: z.string(),
});

export type OperationFormShape = {
  readonly primitive: MovementPrimitive | null;
};

/**
 * Механізм вирішує, які поля обов'язкові (§3.2), тож схема будується з нього, а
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
      lines: z
        .array(operationLineSchema)
        .min(1, 'Операція має містити щонайменше один рядок майна'),
    })
    .superRefine((values, context) => {
      // Поля, яких механізм не має, схема не читає взагалі: жодна з цих гілок не торкається
      // значення сторони, що не існує для обраного механізму.
      if (takesFromSource(shape.primitive) && values.sourceLocationId === '') {
        context.addIssue({
          code: 'custom',
          path: ['sourceLocationId'],
          message: changesServiceState(shape.primitive)
            ? 'Виберіть місце зберігання'
            : 'Вкажіть, звідки вибуває майно',
        });
      }

      if (hasDestinationFields(shape.primitive) && values.destinationLocationId === '') {
        context.addIssue({
          code: 'custom',
          path: ['destinationLocationId'],
          message: 'Вкажіть, куди надходить майно',
        });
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

      // Частка — пара (номер, запуск): одна операція може брати кілька часток одного номера,
      // але ту саму частку двічі відхиляє й бекенд (`DUPLICATE_SHARE`).
      const seenShares = new Set<string>();
      values.lines.forEach((line, index) => {
        if (takesFromSource(shape.primitive) && line.serviceOperationId === UNSELECTED_SHARE) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'serviceOperationId'],
            message: 'Оберіть частку майна',
          });
        }
        const shareKey = shareValue(
          line.inventoryItemId,
          lineLaunch(shape.primitive, line.serviceOperationId) ?? '',
        );
        if (line.inventoryItemId === '') {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'inventoryItemId'],
            message: 'Оберіть інвентарний номер',
          });
        } else if (seenShares.has(shareKey)) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'inventoryItemId'],
            message: 'Майно з цим станом і датою введення вже є в операції',
          });
        } else {
          seenShares.add(shareKey);
        }

        if (
          shape.primitive === 'DECOMMISSION' &&
          line.inventoryItemId !== '' &&
          line.serviceOperationId === ''
        ) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'serviceOperationId'],
            message: 'Оберіть дату введення майна, яке повертаєте на зберігання',
          });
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

export type OperationLineInput = OperationFormInput['lines'][number];

export const emptyOperationLine: OperationLineInput = {
  inventoryItemId: '',
  serviceOperationId: '',
  quantity: '',
};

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
    lines: [emptyOperationLine],
  };
}
