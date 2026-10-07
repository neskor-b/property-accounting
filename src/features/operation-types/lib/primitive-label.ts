import type { MovementPrimitive } from '../../../shared/schemas';

// The mechanism of an operation type is a closed set in code (core §3). The maps belong to the feature that shows
// the type configuration; the operation journal names a movement with a sentence, not with this label.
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
