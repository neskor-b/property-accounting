import type { MovementPrimitive } from '../../shared/operations/movement';

/**
 * Ukrainian names, hints and menu grouping for the five movement mechanisms. The mechanism is a
 * closed set in code (core §3), so this is a leaf module shared by every feature that names one:
 * the operation-type settings, the home quick-create menu and the operation wizard. The operation
 * journal names a movement with a sentence, not with this label.
 */
const labels: Readonly<Record<MovementPrimitive, string>> = {
  INCOMING: 'Надходження',
  TRANSFER: 'Переміщення',
  OUTGOING: 'Вибуття',
  COMMISSION: 'Введення в експлуатацію',
  DECOMMISSION: 'Повернення на зберігання',
};

const hints: Readonly<Record<MovementPrimitive, string>> = {
  INCOMING: 'Майно з’являється в отримувача',
  TRANSFER: 'Переносить майно від джерела до отримувача',
  OUTGOING: 'Майно зникає з джерела',
  COMMISSION: 'Вводить зазначену кількість майна в експлуатацію з дати операції',
  DECOMMISSION: 'Повертає зазначену кількість майна з експлуатації на зберігання',
};

export const primitiveGroups: readonly {
  readonly label: 'Рух майна' | 'Стан майна';
  readonly primitives: readonly MovementPrimitive[];
}[] = [
  { label: 'Рух майна', primitives: ['INCOMING', 'TRANSFER', 'OUTGOING'] },
  { label: 'Стан майна', primitives: ['COMMISSION', 'DECOMMISSION'] },
];

export function primitiveLabel(primitive: MovementPrimitive): string {
  return labels[primitive];
}

export function primitiveHint(primitive: MovementPrimitive): string {
  return hints[primitive];
}
