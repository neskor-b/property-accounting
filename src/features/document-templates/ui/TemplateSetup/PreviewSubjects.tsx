import { Flex, Form } from 'antd';
import { useId } from 'react';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { InventoryItemSelect } from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import styles from './TemplateSetup.module.css';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

type Props = {
  readonly source: 'PERSON' | 'INVENTORY';
  readonly person: ResponsiblePersonDto | null;
  readonly onPersonChange: (person: ResponsiblePersonDto) => void;
  readonly itemId: string;
  readonly item: InventorySummaryDto | null;
  readonly itemError: Error | null;
  readonly onItemChange: (itemId: string) => void;
};

// Only the examples in the field tables depend on these: nothing here is saved with the template.
export function PreviewSubjects({
  source,
  person,
  onPersonChange,
  itemId,
  item,
  itemError,
  onItemChange,
}: Props) {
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
            <InventoryItemSelect
              id={itemFieldId}
              label="Майно для прикладу"
              value={itemId}
              selectedItem={item}
              selectedItemError={itemId === '' ? null : itemError}
              onChange={onItemChange}
              onBlur={() => undefined}
            />
          </Form.Item>
        ) : null}
      </Flex>
    </Form>
  );
}
