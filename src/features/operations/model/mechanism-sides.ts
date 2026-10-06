import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';

// Як майстер читає механізм (спека часток §3, §5.2): які поля тримачів він малює, яку частку
// бере рядок і які частки йому придатні. Це швидкий відгук форми; авторитетні відмови
// (`HOLDER_MISMATCH`, `SHARE_NOT_IN_STORAGE`, `SHARE_NOT_IN_SERVICE`) дає бекенд.

/** Введення й повернення змінюють стан частки в одного тримача, не рухаючи майно. */
export function changesServiceState(primitive: MovementPrimitive | null): boolean {
  return primitive === 'COMMISSION' || primitive === 'DECOMMISSION';
}

/**
 * Поля джерела форми: звідки вибуває майно або тримач механізму стану. Тримач живе в полях
 * джерела, бо саме з його часток рядок бере кількість.
 */
export function takesFromSource(primitive: MovementPrimitive | null): boolean {
  return primitive === 'TRANSFER' || primitive === 'OUTGOING' || changesServiceState(primitive);
}

/** Окремі поля отримувача; механізм стану пише в отримувача того самого тримача. */
export function hasDestinationFields(primitive: MovementPrimitive | null): boolean {
  return primitive === 'INCOMING' || primitive === 'TRANSFER';
}

/**
 * Запуск частки, яку бере рядок. Надходження не має джерела, а введення бере лише частку на
 * зберіганні, тож значення поля для них не читається — навіть якщо лишилося від іншого типу.
 */
export function lineLaunch(
  primitive: MovementPrimitive | null,
  serviceOperationId: string,
): string | null {
  if (primitive === 'INCOMING' || primitive === 'COMMISSION' || serviceOperationId === '') {
    return null;
  }
  return serviceOperationId;
}

/** Введення бере лише частки на зберіганні, повернення — лише в експлуатації, рух — будь-яку. */
export function eligibleShares(
  primitive: MovementPrimitive | null,
  shares: readonly AvailableBalanceDto[],
): readonly AvailableBalanceDto[] {
  if (primitive === 'COMMISSION') {
    return shares.filter((share) => share.serviceOperationId === null);
  }
  if (primitive === 'DECOMMISSION') {
    return shares.filter((share) => share.serviceOperationId !== null);
  }
  return shares;
}

/** UI-only unselected state, distinct from the empty string representing storage. */
export const UNSELECTED_SHARE = '__unselected_share__';
