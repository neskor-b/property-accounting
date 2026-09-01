import type { MovementPrimitive } from '../../../shared/schemas';

// Три примітиви руху — ядро §3, і їх ніколи не стане більше. Мапа належить фічі, що показує
// конфігурацію типів; журнал операцій називає рух реченням, а не цим ярликом.
const labels: Readonly<Record<MovementPrimitive, string>> = {
  INCOMING: 'Надходження',
  TRANSFER: 'Переміщення',
  OUTGOING: 'Вибуття',
};

export function movementPrimitiveLabel(primitive: MovementPrimitive): string {
  return labels[primitive];
}
