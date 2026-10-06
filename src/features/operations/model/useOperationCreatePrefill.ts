import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { initialOperationTypeId } from './operation-type-scope';
import type { MovementPrimitive } from '../../../shared/schemas';
import { useOperationTypes } from '../../operation-types';
import type { OperationFormInput } from './operation-form-schema';
import { operationFormValuesFromSearch } from './operation-form-values';

const operationCreateRoute = getRouteApi('/operations/new');

/**
 * The local calendar date, not the UTC one: `toISOString` in Kyiv names yesterday for three hours
 * every night. `sv-SE` is the locale whose short date format already is `YYYY-MM-DD`.
 */
function todayIsoDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}

type OperationCreatePrefill = {
  /** Механізм названо, але активні типи ще не прочитано — форму зарано наповнювати. */
  readonly isResolvingType: boolean;
  readonly primitiveScope: MovementPrimitive | null;
  /** Механізм названо, а жодного активного типу з ним немає. */
  readonly missingMechanism: MovementPrimitive | null;
  readonly defaultValues: OperationFormInput;
  readonly inventoryIdAfterPosting: string | null;
  /**
   * Форма читає значення за замовчуванням один раз; інше передзаповнення того самого маршруту
   * (пропозиція введення, відкрита з майстра) монтує її наново.
   */
  readonly formKey: string;
};

/**
 * Передзаповнення майстра з маршруту (спека часток §5.1): якщо активний тип названого механізму
 * один, він обраний; якщо кілька — вибір за користувачем; якщо жодного — екран це пояснює.
 */
export function useOperationCreatePrefill(): OperationCreatePrefill {
  const search = operationCreateRoute.useSearch();
  const operationTypes = useOperationTypes();
  // Read once per mount, same reasoning as `InventoryCreateForm`: a form that quietly changed its
  // own date at midnight would be a second owner of the value the user is looking at.
  const [today] = useState(todayIsoDate);

  const mechanismTypes =
    search.primitive === undefined || operationTypes.data === undefined
      ? null
      : operationTypes.data.filter((type) => type.primitive === search.primitive);

  return {
    primitiveScope: search.primitive ?? null,
    isResolvingType: search.primitive !== undefined && operationTypes.isLoading,
    missingMechanism:
      search.primitive !== undefined && mechanismTypes?.length === 0 ? search.primitive : null,
    defaultValues: operationFormValuesFromSearch(
      search,
      today,
      initialOperationTypeId(
        operationTypes.data ?? [],
        search.primitive ?? null,
        search.operationTypeId,
      ),
    ),
    inventoryIdAfterPosting:
      search.returnToInventory === true ? (search.inventoryItemId ?? null) : null,
    formKey: JSON.stringify(search),
  };
}
