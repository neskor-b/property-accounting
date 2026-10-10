import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { initialOperationTypeId } from './operation-type-scope';
import type { MovementPrimitive } from '../../../shared/operations/movement';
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
  /** The mechanism is named but the active types are not read yet: too early to populate the form. */
  readonly isResolvingType: boolean;
  readonly primitiveScope: MovementPrimitive | null;
  /** The mechanism is named and there is no active type with it. */
  readonly missingMechanism: MovementPrimitive | null;
  readonly defaultValues: OperationFormInput;
  readonly inventoryIdAfterPosting: string | null;
  /**
   * The form reads default values once; any other prefill of the same route
   * (a commissioning offer opened from the wizard) mounts it anew.
   */
  readonly formKey: string;
};

/**
 * Prefill of the wizard from the route (share spec §5.1): if the named mechanism has one active type,
 * it is chosen; if several, the choice is the user's; if none, the screen explains it.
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
