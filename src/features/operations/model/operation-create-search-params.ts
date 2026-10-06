import { z } from 'zod';
import type { PostedOperationDto } from '../../../shared/contracts';
import { movementPrimitiveSchema } from '../../../shared/schemas';

// Передзаповнення майстра з дії над часткою (спека часток §5.1). Кожне поле необов'язкове й
// падає в `undefined` на зіпсованому URL: майстер тоді просто відкривається порожнім.
export const operationCreateSearchParamsSchema = z.object({
  operationTypeId: z.string().min(1).optional().catch(undefined),
  primitive: movementPrimitiveSchema.optional().catch(undefined),
  locationId: z.string().min(1).optional().catch(undefined),
  personId: z.string().min(1).optional().catch(undefined),
  inventoryItemId: z.string().min(1).optional().catch(undefined),
  serviceOperationId: z.string().min(1).optional().catch(undefined),
  quantityMilli: z.number().int().positive().optional().catch(undefined),
  // Дію почато з картки майна — після проведення майстер повертає на картку `inventoryItemId`
  // (спека часток §5.1). Сам номер лише передзаповнює рядок.
  returnToInventory: z.boolean().optional().catch(undefined),
});

export type OperationCreateSearchParams = z.infer<typeof operationCreateSearchParamsSchema>;

/**
 * Пропозиція після переміщення (спека часток §5.2): введення з отримувачем як тримачем і
 * першим отриманим номером на зберіганні; решту часток додає «Додати всі частки на
 * зберіганні». Частка, що приїхала вже в експлуатації, вводити нічого не потребує, тож без
 * жодної отриманої частки на зберіганні пропозиції немає.
 */
export function commissionOfferSearch(posted: PostedOperationDto): OperationCreateSearchParams | null {
  if (posted.primitive !== 'TRANSFER' || posted.state !== 'POSTED' || posted.destination === null) {
    return null;
  }
  const receivedInStorage = posted.lines.find((line) => line.serviceOperationId === null);
  if (receivedInStorage === undefined) {
    return null;
  }
  return {
    primitive: 'COMMISSION',
    locationId: posted.destination.locationId,
    personId: posted.destination.personId ?? undefined,
    inventoryItemId: receivedInStorage.inventoryItemId,
    quantityMilli: receivedInStorage.quantityMilli,
  };
}
