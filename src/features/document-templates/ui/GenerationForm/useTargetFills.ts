import { useFormContext, useWatch } from 'react-hook-form';
import type {
  AutofillOperationDto,
  TemplateFormDto,
} from '../../../../shared/document-templates/contract';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import {
  operationTargets,
  targetFill,
  type OperationTarget,
  type TargetFill,
  type TemplateSettings,
} from '../../model/operation-autofill';

export type TargetWithFill = { readonly target: OperationTarget; readonly fill: TargetFill };

/**
 * The targets of the chosen operation in resolver order, each with how far the current form values
 * fill it (specification §8.8). Empty without an operation. Must run under the generation form's
 * `FormProvider`; it re-renders on a change of a field outside lists or of a pick, and on whether a
 * list holds rows of the source, never on typing in a list cell.
 */
export function useTargetFills(input: {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly operation: AutofillOperationDto | null;
}): readonly TargetWithFill[] {
  const { form, settings, operation } = input;
  const { control } = useFormContext<GenerationFormValues>();
  const [fields, rolePicks] = useWatch({ control, name: ['fields', 'rolePicks'] });
  const listsFromOperation = useWatch({
    control,
    name: 'lists',
    compute: (lists) => lists.map((list) => list.rows.some((row) => row.fromOperation)),
  });
  if (operation === null) return [];
  return operationTargets({ form, settings, operation }).map((target) => ({
    target,
    fill: targetFill(target, { fields, rolePicks, listsFromOperation }),
  }));
}
