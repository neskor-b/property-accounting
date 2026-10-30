import { z } from 'zod';
import type { PostedOperationDto } from '../../../shared/operations/contract';
import { movementPrimitiveSchema } from '../../../shared/operations/movement';

// Prefill of the wizard from an action on a share (share spec §5.1). Every field is optional and
// falls to `undefined` on a corrupted URL: the wizard then simply opens empty.
export const operationCreateSearchParamsSchema = z.object({
  chooseShare: z.boolean().optional().catch(undefined),
  operationTypeId: z.string().min(1).optional().catch(undefined),
  primitive: movementPrimitiveSchema.optional().catch(undefined),
  receivedLines: z
    .array(
      z.object({
        inventoryItemId: z.string().min(1),
        quantityMilli: z.number().int().positive(),
      }),
    )
    .optional()
    .catch(undefined),
  locationId: z.string().min(1).optional().catch(undefined),
  personId: z.string().min(1).optional().catch(undefined),
  inventoryItemId: z.string().min(1).optional().catch(undefined),
  servedSince: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u)
    .optional()
    .catch(undefined),
  quantityMilli: z.number().int().positive().optional().catch(undefined),
  // The action was started from a property card: after posting, the wizard returns to the card `inventoryItemId`
  // (share spec §5.1). The number itself only prefills the line.
  returnToInventory: z.boolean().optional().catch(undefined),
  // «Повторити операцію» from an operation card: the wizard is filled from that operation (§8.3).
  // It replaces every other prefill field.
  repeatOperationId: z.string().min(1).optional().catch(undefined),
});

export type OperationCreateSearchParams = z.infer<typeof operationCreateSearchParamsSchema>;

/** The offer after a movement carries only what was received into storage, with exact quantities. */
export function commissionOfferSearch(
  posted: PostedOperationDto,
): OperationCreateSearchParams | null {
  if (posted.primitive !== 'TRANSFER' || posted.state !== 'POSTED' || posted.destination === null) {
    return null;
  }
  const receivedInStorage = posted.lines.filter((line) => line.servedSince === null);
  if (receivedInStorage.length === 0) {
    return null;
  }
  return {
    primitive: 'COMMISSION',
    locationId: posted.destination.locationId,
    personId: posted.destination.personId ?? undefined,
    receivedLines: receivedInStorage.map(({ inventoryItemId, quantityMilli }) => ({
      inventoryItemId,
      quantityMilli,
    })),
  };
}
