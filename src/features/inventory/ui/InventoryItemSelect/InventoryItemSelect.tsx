import type { InventorySearchRequest } from '../../../../shared/schemas';
import { Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useInventoryOptionSource } from '../../api/inventory-api';
import { formatInventoryItemLabel } from '../../lib/formatInventoryItemLabel';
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
};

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
}: InventoryItemSelectProps) {
  const source = useInventoryOptionSource({
    filters,
    selectedValue: value,
    selectedItem,
    selectedItemError,
    toOption: (item) => ({ value: item.id, label: formatInventoryItemLabel(item) }),
  });

  return (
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
      popupAction={null}
    />
  );
}
