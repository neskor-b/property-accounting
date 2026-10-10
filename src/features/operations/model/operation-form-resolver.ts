import { zodResolver } from '@hookform/resolvers/zod';
import type { Resolver } from 'react-hook-form';
import type { OperationTypeDto } from '../../../shared/operation-types/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import {
  buildOperationFormSchema,
  type OperationFormInput,
  type OperationFormValues,
} from './operation-form-schema';
import { operationTypesForPrimitive, resolveOperationPrimitive } from './operation-type-scope';

/**
 * The operation form's resolver. A chosen type outside the creation `scope` is refused on
 * `operationTypeId`; anything else is validated by the schema of the mechanism the values
 * resolve to, rebuilt on every validation because the chosen type decides which fields are
 * required.
 */
export function operationFormResolver(context: {
  readonly types: readonly OperationTypeDto[];
  readonly scope: MovementPrimitive | null;
  readonly currentType: { readonly id: string; readonly primitive: MovementPrimitive } | null;
}): Resolver<OperationFormInput, undefined, OperationFormValues> {
  const { types, scope, currentType } = context;
  const availableTypes = operationTypesForPrimitive(types, scope);
  return (values, resolverContext, options) => {
    if (
      scope !== null &&
      values.operationTypeId !== '' &&
      !availableTypes.some((type) => type.id === values.operationTypeId)
    ) {
      return {
        values: {},
        errors: {
          operationTypeId: { type: 'validate', message: 'Виберіть тип операції для цієї дії' },
        },
      };
    }
    const primitive = resolveOperationPrimitive({
      types,
      operationTypeId: values.operationTypeId,
      scope,
      currentType,
    });
    return zodResolver(buildOperationFormSchema({ primitive }))(values, resolverContext, options);
  };
}
