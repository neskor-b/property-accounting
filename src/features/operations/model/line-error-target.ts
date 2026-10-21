import type { FieldErrors } from 'react-hook-form';
import type { OperationFormInput } from './operation-form-schema';

type LinePart = 'inventory' | 'quantity';

/** DOM id of a line control; the one source of the `operation-line-…` ids. */
export function operationLineElementId(index: number, part: LinePart): string {
  return `operation-line-${index}-${part}`;
}

/**
 * The first line to reveal after a rejected submit: the lowest index with an error, and the control
 * to focus in it — the item select when the item or its share failed, else the quantity. `null`
 * when no line has an error, or when any other field also failed: that field takes the focus and
 * the list must not jump away from it.
 */
export function firstLineErrorTarget(
  errors: FieldErrors<OperationFormInput>,
): { readonly index: number; readonly elementId: string } | null {
  if (Object.keys(errors).some((name) => name !== 'lines')) return null;
  const lineErrors = errors.lines;
  if (!Array.isArray(lineErrors)) return null;

  const index = lineErrors.findIndex((lineError) => lineError !== undefined);
  if (index === -1) return null;

  const lineError = lineErrors[index];
  const part: LinePart =
    lineError?.inventoryItemId !== undefined || lineError?.servedSince !== undefined
      ? 'inventory'
      : 'quantity';
  return { index, elementId: operationLineElementId(index, part) };
}
