import { Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useInventoryOptionSource } from '../../api/inventory-api';
import { formatInventoryItemLabel } from '../../lib/formatInventoryItemLabel';
import styles from './InventoryItemSelect.module.css';

type InventoryItemSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
};

export function InventoryItemSelect({
  id,
  label,
  value,
  onChange,
  onBlur,
  disabled,
}: InventoryItemSelectProps) {
  const source = useInventoryOptionSource({
    selectedValue: value,
    toOption: (item) => ({ value: item.id, label: formatInventoryItemLabel(item) }),
  });

  return (
    <SearchSelect
      id={id}
      label={label}
      placeholder="Не вказано"
      source={source}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      disabled={disabled}
      emptyNotice={
        <Typography.Text type="secondary" className={styles.notice}>
          Карток майна ще немає. <Link to="/inventory/new">Створити першу картку</Link>
        </Typography.Text>
      }
      popupAction={null}
    />
  );
}
