import { Flex, Form, Typography } from 'antd';
import { useId } from 'react';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import {
  InventoryItemSelect,
  InventoryShareSelect,
  useInventoryShareSource,
} from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import styles from './TemplateSetup.module.css';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

type Props = {
  readonly source: 'PERSON' | 'INVENTORY';
  readonly person: ResponsiblePersonDto | null;
  readonly onPersonChange: (person: ResponsiblePersonDto) => void;
  // A card for the fields of a card, a share for the service start and term.
  readonly inventory: {
    readonly selection: 'CARD' | 'SHARE';
    readonly value: string;
    readonly item: InventorySummaryDto | null;
    readonly error: Error | null;
    readonly onChange: (value: string) => void;
  };
};

// Only the examples in the field tables depend on these: nothing here is saved with the template.
export function PreviewSubjects({ source, person, onPersonChange, inventory }: Props) {
  const personId = useId();
  const itemFieldId = useId();

  return (
    <Form layout="vertical" className={styles.preview}>
      <Flex gap="middle" wrap>
        {source === 'PERSON' ? (
          <Form.Item
            label="Особа для прикладу"
            htmlFor={personId}
            style={{ flex: 1, minWidth: 240, marginBottom: 0 }}
          >
            <PersonSelect
              id={personId}
              value={person?.id ?? null}
              onChange={onPersonChange}
              attributeIds={[]}
            />
          </Form.Item>
        ) : null}
        {source === 'INVENTORY' ? (
          <Form.Item
            label="Майно для прикладу"
            htmlFor={itemFieldId}
            style={{ flex: 1, minWidth: 240, marginBottom: 0 }}
          >
            {inventory.selection === 'SHARE' ? (
              <PreviewShareSelect
                id={itemFieldId}
                value={inventory.value}
                onChange={inventory.onChange}
              />
            ) : (
              <InventoryItemSelect
                id={itemFieldId}
                label="Майно для прикладу"
                value={inventory.value}
                selectedItem={inventory.item}
                selectedItemError={inventory.value === '' ? null : inventory.error}
                onChange={inventory.onChange}
                onBlur={() => undefined}
              />
            )}
          </Form.Item>
        ) : null}
      </Flex>
    </Form>
  );
}

function PreviewShareSelect({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const source = useInventoryShareSource(value);
  return (
    <InventoryShareSelect
      id={id}
      label="Майно та частка для прикладу"
      selection={{ value, disabled: false }}
      source={source}
      onChange={onChange}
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
