import type { InventoryError } from '../../ports/catalog-repositories';

export const inventoryStorageFailure: InventoryError = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося виконати операцію з даними',
};

export function inventoryCardNotFound(id: string): InventoryError {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: id,
  };
}
