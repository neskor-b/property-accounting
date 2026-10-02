import { App as AntdApp } from 'antd';
import { useId } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { TemplateRoleDto } from '../../../../shared/contracts';
import { InventoryItemSelect, useInventorySummariesLoader, useInventorySummariesQuery } from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import type { RoleSubject } from './useGenerationInflection';

type Props = {
  readonly id?: string;
  // The name of a picker that has no label beside it, such as a list cell.
  readonly ariaLabel?: string;
  readonly role: TemplateRoleDto;
  // Attributes the role's fields take from a person: shown under the name and searched with it.
  readonly attributeIds: readonly string[];
  // The id picked last: a person or an inventory card, by the role's kind.
  readonly value: string | null;
  readonly onPick: (input: { readonly subject: RoleSubject; readonly subjectId: string }) => void;
};

export function RolePicker({ id, ariaLabel, role, attributeIds, value, onPick }: Props) {
  const generatedId = useId();
  if (role.kind === 'PERSON') {
    return (
      <PersonSelect
        id={id ?? generatedId}
        ariaLabel={ariaLabel}
        value={value}
        attributeIds={attributeIds}
        placeholder={`Оберіть особу для ролі «${role.name}»`}
        onChange={(person) => onPick({ subject: { kind: 'PERSON', person }, subjectId: person.id })}
      />
    );
  }
  return <InventoryRolePicker id={id ?? generatedId} role={role} value={value} onPick={onPick} />;
}

function InventoryRolePicker({ id, role, value, onPick }: Pick<Props, 'role' | 'value' | 'onPick'> & { readonly id: string }) {
  const { notification } = AntdApp.useApp();
  const summaries = useInventorySummariesQuery(value === null ? [] : [value]);
  const loadSummaries = useInventorySummariesLoader();

  async function pick(inventoryItemId: string): Promise<void> {
    try {
      const item = (await loadSummaries([inventoryItemId])).find((candidate) => candidate.id === inventoryItemId);
      if (item) onPick({ subject: { kind: 'INVENTORY', item }, subjectId: item.id });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося завантажити картку майна'));
    }
  }

  return (
    <InventoryItemSelect
      id={id}
      label={`Майно для ролі «${role.name}»`}
      value={value ?? ''}
      selectedItem={summaries.data?.find((item) => item.id === value) ?? null}
      selectedItemError={value === null ? null : summaries.error}
      onChange={(inventoryItemId) => void pick(inventoryItemId)}
      onBlur={() => undefined}
      disabled={false}
    />
  );
}
