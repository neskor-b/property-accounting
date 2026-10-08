import { App as AntdApp } from 'antd';
import { useId } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  InventoryItemSelect,
  useInventorySummariesLoader,
  useInventorySummariesQuery,
} from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import type { FillSlot } from '../../model/template-roles';
import type { RoleSubject } from './useGenerationInflection';

type Props = {
  readonly id?: string;
  // The name of a picker that has no label beside it, such as a list cell.
  readonly ariaLabel?: string;
  readonly slot: FillSlot;
  // Attributes the role's fields take from a person: shown under the name and searched with it.
  readonly attributeIds: readonly string[];
  // The id picked last: a person or an inventory card, by the slot's kind.
  readonly value: string | null;
  readonly onPick: (input: { readonly subject: RoleSubject; readonly subjectId: string }) => void;
  readonly onClear: () => void;
};

export function RolePicker({ id, ariaLabel, slot, attributeIds, value, onPick, onClear }: Props) {
  const generatedId = useId();
  if (slot.kind === 'PERSON') {
    return (
      <PersonSelect
        id={id ?? generatedId}
        ariaLabel={ariaLabel}
        value={value}
        attributeIds={attributeIds}
        placeholder={`Оберіть особу для ролі «${slot.name}»`}
        onChange={(person) => onPick({ subject: { kind: 'PERSON', person }, subjectId: person.id })}
      />
    );
  }
  return (
    <InventoryPicker
      id={id ?? generatedId}
      ariaLabel={ariaLabel}
      value={value}
      onPick={onPick}
      onClear={onClear}
    />
  );
}

function InventoryPicker({
  id,
  ariaLabel,
  value,
  onPick,
  onClear,
}: Pick<Props, 'ariaLabel' | 'value' | 'onPick' | 'onClear'> & { readonly id: string }) {
  const { notification } = AntdApp.useApp();
  const summaries = useInventorySummariesQuery(value ? [value] : []);
  const loadSummaries = useInventorySummariesLoader();

  async function pick(inventoryItemId: string): Promise<void> {
    if (inventoryItemId === '') {
      onClear();
      return;
    }
    try {
      const item = (await loadSummaries([inventoryItemId])).find(
        (candidate) => candidate.id === inventoryItemId,
      );
      if (item) onPick({ subject: { kind: 'INVENTORY', item }, subjectId: item.id });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося завантажити картку майна'));
    }
  }

  return (
    <InventoryItemSelect
      id={id}
      label={ariaLabel ?? 'Майно'}
      value={value ?? ''}
      selectedItem={summaries.data?.find((item) => item.id === value) ?? null}
      selectedItemError={value === null ? null : summaries.error}
      onChange={(inventoryItemId) => void pick(inventoryItemId)}
      onBlur={() => undefined}
    />
  );
}
