import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { initialOperationTypeId } from './operation-type-scope';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { useOperationTypes } from '../../operation-types';
import { useOperationCardQuery } from '../api/operation-api';
import type { OperationFormInput } from './operation-form-schema';
import {
  operationFormValuesForRepeat,
  operationFormValuesFromSearch,
} from './operation-form-values';

const operationCreateRoute = getRouteApi('/operations/new');

/**
 * The local calendar date, not the UTC one: `toISOString` in Kyiv names yesterday for three hours
 * every night. `sv-SE` is the locale whose short date format already is `YYYY-MM-DD`.
 */
function todayIsoDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}

/** A failed read leaves the form empty, so the screen has to say why. */
type RepeatPrefill =
  | { readonly status: 'none' }
  | { readonly status: 'failed'; readonly message: string }
  | { readonly status: 'filled'; readonly operationId: string; readonly operationDate: string };

type OperationCreatePrefill = {
  /**
   * The mechanism is named but the active types (or the operation being repeated) are not read
   * yet: too early to populate the form.
   */
  readonly isResolvingType: boolean;
  /** «Повторити операцію»: whether the form was filled from another operation. */
  readonly repeat: RepeatPrefill;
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

function repeatPrefill(
  operationId: string | undefined,
  repeated: ReturnType<typeof useOperationCardQuery>,
): RepeatPrefill {
  if (operationId === undefined || repeated.isLoading) return { status: 'none' };
  if (repeated.isError) {
    return { status: 'failed', message: 'Не вдалося завантажити операцію, яку потрібно повторити' };
  }
  if (!repeated.data) {
    return { status: 'failed', message: 'Операцію, яку потрібно повторити, не знайдено' };
  }
  return { status: 'filled', operationId, operationDate: repeated.data.operationDate };
}

/**
 * Prefill of the wizard from the route (share spec §5.1): if the named mechanism has one active type,
 * it is chosen; if several, the choice is the user's; if none, the screen explains it.
 */
export function useOperationCreatePrefill(): OperationCreatePrefill {
  const search = operationCreateRoute.useSearch();
  const operationTypes = useOperationTypes();
  const repeated = useOperationCardQuery(search.repeatOperationId ?? null);
  // Read once per mount, same reasoning as `InventoryCreateForm`: a form that quietly changed its
  // own date at midnight would be a second owner of the value the user is looking at.
  const [today] = useState(todayIsoDate);

  const repeatedCard = repeated.data ?? null;
  const primitive = repeatedCard?.primitive ?? search.primitive;
  const mechanismTypes =
    primitive === undefined || operationTypes.data === undefined
      ? null
      : operationTypes.data.filter((type) => type.primitive === primitive);
  const operationTypeId = initialOperationTypeId(
    operationTypes.data ?? [],
    primitive ?? null,
    repeatedCard?.operationTypeId ?? search.operationTypeId,
  );

  return {
    primitiveScope: primitive ?? null,
    isResolvingType: repeated.isLoading || (primitive !== undefined && operationTypes.isLoading),
    repeat: repeatPrefill(search.repeatOperationId, repeated),
    missingMechanism: primitive !== undefined && mechanismTypes?.length === 0 ? primitive : null,
    defaultValues:
      repeatedCard === null
        ? operationFormValuesFromSearch(search, today, operationTypeId)
        : operationFormValuesForRepeat(repeatedCard, today, operationTypeId),
    inventoryIdAfterPosting:
      search.returnToInventory === true ? (search.inventoryItemId ?? null) : null,
    formKey: JSON.stringify(search),
  };
}
