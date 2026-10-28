import type {
  InventorySearchRequest,
  InventorySummaryDto,
} from '../../../../shared/inventory/contract';
import { PlusOutlined } from '@ant-design/icons';
import { Button, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useInventoryOptionSource } from '../../api/inventory-api';
import { formatInventoryItemLabel } from '../../lib/formatInventoryItemLabel';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { InventoryCardCreateModal } from '../InventoryCardCreateModal';
import styles from './InventoryItemSelect.module.css';

type InventoryItemSelectProps = {
  readonly filters?: Pick<InventorySearchRequest, 'locationId' | 'personId' | 'ids'>;
  readonly id: string;
  readonly label: string;
  readonly value: string;
  // OperationLinesFields resolves all selected rows in one batch and passes this domain value to
  // the entity-owned picker, which then has no reason to fetch one selected record per field.
  readonly selectedItem: InventorySummaryDto | null;
  readonly selectedItemError: Error | null;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled?: boolean;
  /**
   * Ends the list with «Створити картку майна», which opens the card-only creation window and
   * selects the new card. Only where a card without balance is a valid choice, such as an intake.
   */
  readonly allowCreate?: boolean;
};

/** The field that picks one inventory card, searched page by page. */
export function InventoryItemSelect({
  filters,
  id,
  label,
  value,
  selectedItem,
  selectedItemError,
  onChange,
  onBlur,
  disabled,
  allowCreate = false,
}: InventoryItemSelectProps) {
  const creationModal = useModalTarget<true>();
  const canCreate = allowCreate && disabled !== true;
  const source = useInventoryOptionSource({
    filters,
    selectedValue: value,
    selectedItem,
    selectedItemError,
    toOption: (item) => ({ value: item.id, label: formatInventoryItemLabel(item) }),
  });

  return (
    <>
      <SearchSelect
        id={id}
        label={label}
        popupWidth={560}
        placeholder="Не вказано"
        source={source}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        emptyNotice={
          disabled ? null : (
            <Typography.Text type="secondary" className={styles.notice}>
              {filters ? (
                'У вибраного джерела немає доступного майна.'
              ) : (
                <>
                  Карток майна ще немає. <Link to="/inventory/new">Створити першу картку</Link>
                </>
              )}
            </Typography.Text>
          )
        }
        popupAction={
          canCreate ? (
            <Button
              type="link"
              size="small"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => creationModal.open(true)}
            >
              Створити картку майна
            </Button>
          ) : null
        }
      />
      {canCreate ? (
        <InventoryCardCreateModal
          key={creationModal.session}
          open={creationModal.target !== null}
          onCreated={(card) => {
            creationModal.close();
            onChange(card.id);
          }}
          onCancel={creationModal.close}
        />
      ) : null}
    </>
  );
}
