import { Flex, Form } from 'antd';
import { useId } from 'react';
import type { InventorySummaryDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { InventoryItemSelect } from '../../../inventory';
import { PersonSelect } from '../../../responsible-people';
import styles from './TemplateSetup.module.css';

type Props = {
  readonly person: ResponsiblePersonDto | null;
  readonly onPersonChange: (person: ResponsiblePersonDto) => void;
  readonly itemId: string;
  readonly item: InventorySummaryDto | null;
  readonly itemError: Error | null;
  readonly onItemChange: (itemId: string) => void;
};

// Only the examples in the field tables depend on these: nothing here is saved with the template.
export function PreviewSubjects({ person, onPersonChange, itemId, item, itemError, onItemChange }: Props) {
  const personId = useId();
  const itemFieldId = useId();

  return (
    <Form layout="vertical" className={styles.preview}>
      <Flex gap="middle" wrap>
        <Form.Item label="Показувати приклад для особи" htmlFor={personId} style={{ flex: 1, minWidth: 240, marginBottom: 0 }}>
          <PersonSelect id={personId} value={person?.id ?? null} onChange={onPersonChange} attributeIds={[]} />
        </Form.Item>
        <Form.Item label="Показувати приклад для майна" htmlFor={itemFieldId} style={{ flex: 1, minWidth: 240, marginBottom: 0 }}>
          <InventoryItemSelect
            id={itemFieldId}
            label="Майно для прикладу"
            value={itemId}
            selectedItem={item}
            selectedItemError={itemId === '' ? null : itemError}
            onChange={onItemChange}
            onBlur={() => undefined}
            disabled={false}
          />
        </Form.Item>
      </Flex>
    </Form>
  );
}
