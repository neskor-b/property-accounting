import { App as AntdApp, Typography } from 'antd';
import { useId, useRef } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  InventoryItemSelect,
  InventoryShareSelect,
  parseInventoryShareChoiceKey,
  useInventoryShareSource,
  useInventorySummariesLoader,
  useInventorySummariesQuery,
} from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import { useTemplateServiceValuesLoader } from '../../api/document-template-api';
import type { FillSlot } from '../../model/template-roles';
import type { RoleSubject } from './useGenerationInflection';

type Props = {
  readonly id?: string;
  // The name of a picker that has no label beside it, such as a list cell.
  readonly ariaLabel?: string;
  readonly slot: FillSlot;
  // Attributes the role's fields take from a person: shown under the name and searched with it.
  readonly attributeIds: readonly string[];
  // The id picked last: a person, an inventory card, or the key of an inventory share, by the slot.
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
  const Picker = slot.selection === 'SHARE' ? SharePicker : CardPicker;
  return (
    <Picker
      id={id ?? generatedId}
      ariaLabel={ariaLabel}
      value={value}
      onPick={onPick}
      onClear={onClear}
    />
  );
}

function CardPicker({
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
      if (item) onPick({ subject: { kind: 'INVENTORY', item, service: null }, subjectId: item.id });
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

type PickerProps = Pick<Props, 'ariaLabel' | 'value' | 'onPick' | 'onClear'> & {
  readonly id: string;
};

function SharePicker({ id, ariaLabel, value, onPick, onClear }: PickerProps) {
  const { notification } = AntdApp.useApp();
  const loadSummaries = useInventorySummariesLoader();
  const loadServiceValues = useTemplateServiceValuesLoader();
  const source = useInventoryShareSource(value ?? '');
  // The latest choice owns the slot: an answer to an earlier one arrives later and is dropped.
  const latestChoice = useRef(0);

  async function pick(key: string): Promise<void> {
    latestChoice.current += 1;
    const choiceNumber = latestChoice.current;
    const choice = key === '' ? null : parseInventoryShareChoiceKey(key);
    if (choice === null) {
      onClear();
      return;
    }
    try {
      const [summaries, service] = await Promise.all([
        loadSummaries([choice.inventoryItemId]),
        loadServiceValues([choice.servedSince]),
      ]);
      if (choiceNumber !== latestChoice.current) return;
      const item = summaries.find((candidate) => candidate.id === choice.inventoryItemId);
      if (item)
        onPick({
          subject: { kind: 'INVENTORY', item, service: service.values[0] },
          subjectId: key,
        });
    } catch (error) {
      if (choiceNumber !== latestChoice.current) return;
      notification.error(failureNotification(error, 'Не вдалося завантажити частку майна'));
    }
  }

  return (
    <InventoryShareSelect
      id={id}
      label={ariaLabel ?? 'Майно'}
      selection={{ value: value ?? '', disabled: false }}
      source={source}
      onChange={(key) => void pick(key)}
      onBlur={() => undefined}
      feedback={{
        placeholder: 'Оберіть майно та частку',
        emptyNotice: (
          <Typography.Text type="secondary">Майна із залишком ще немає.</Typography.Text>
        ),
      }}
    />
  );
}
