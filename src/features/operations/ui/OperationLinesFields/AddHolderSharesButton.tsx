import { App as AntdApp, Button, Tooltip } from 'antd';
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { mechanismTexts } from '../../model/mechanism-texts';
import type { OperationFormInput, OperationLineInput } from '../../model/operation-form-schema';
import { useHolderShareLines } from '../../model/useHolderShareLines';

type AddHolderSharesButtonProps = {
  readonly primitive: MovementPrimitive;
  /** Receives the form's whole new list of lines. */
  readonly onAdded: (lines: OperationLineInput[]) => void;
};

// What the result was computed for; a change while reading makes the result stale.
function selectionKey(values: OperationFormInput): string {
  return JSON.stringify([
    values.operationTypeId,
    values.sourceLocationId,
    values.sourcePersonId,
    values.lines,
  ]);
}

/**
 * «Додати все майно…» of the lines card (spec §8.3): adds every share of the chosen source holder
 * that the mechanism can take. Renders nothing for a mechanism without a source holder. A result
 * that arrives after the user changed the holder, the type or the lines is discarded with a notice
 * instead of overwriting those changes.
 */
export function AddHolderSharesButton({ primitive, onAdded }: AddHolderSharesButtonProps) {
  const { notification } = AntdApp.useApp();
  const toastFailure = useFailureToast();
  const { control, getValues } = useFormContext<OperationFormInput>();
  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const withHolderShareLines = useHolderShareLines();
  const [isAdding, setIsAdding] = useState(false);
  const texts = mechanismTexts(primitive);

  if (texts.addAllSharesAction === null) {
    return null;
  }

  async function addAll(): Promise<void> {
    const values = getValues();
    const selection = selectionKey(values);
    setIsAdding(true);
    try {
      const result = await withHolderShareLines({
        primitive,
        holder: { locationId: values.sourceLocationId, personId: values.sourcePersonId || null },
        currentLines: values.lines,
      });
      if (selectionKey(getValues()) !== selection) {
        notification.info({
          title: 'Форму змінено під час завантаження',
          description: 'Повторіть додавання для поточного вибору. Ваші зміни збережено.',
        });
        return;
      }
      if (result.addedCount === 0) {
        notification.info({
          title: result.hasEligibleShares
            ? 'Усе таке майно вже є в операції'
            : texts.emptyHolderMessage,
        });
        return;
      }
      onAdded(result.lines);
      notification.success({
        title: `Додано позицій: ${result.addedCount}`,
        description: 'Перевірте кількості перед проведенням.',
      });
    } catch (error) {
      toastFailure('Не вдалося завантажити майно тримача')(error);
    } finally {
      setIsAdding(false);
    }
  }

  const hasHolder = sourceLocationId !== '';
  return (
    <Tooltip
      title={
        hasHolder
          ? 'Усі частки вибраного місця та відповідальної особи, кожна окремим рядком на всю кількість'
          : 'Спочатку виберіть місце зберігання'
      }
    >
      <Button disabled={!hasHolder} loading={isAdding} onClick={() => void addAll()}>
        {texts.addAllSharesAction}
      </Button>
    </Tooltip>
  );
}
