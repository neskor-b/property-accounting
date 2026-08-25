import { CloseOutlined } from '@ant-design/icons';
import { Button, Tag } from 'antd';

type FilterChipsProps = {
  readonly chips: readonly { readonly key: string; readonly label: string; readonly onRemove: () => void }[];
  readonly onClearAll: () => void;
};

export function FilterChips({ chips, onClearAll }: FilterChipsProps) {
  if (chips.length === 0) {
    return null;
  }

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
      {chips.map((chip) => (
        <Tag
          key={chip.key}
          closable
          onClose={chip.onRemove}
          closeIcon={<CloseOutlined aria-label="Видалити" />}
        >
          {chip.label}
        </Tag>
      ))}
      <Button type="link" onClick={onClearAll} size="small">
        Скинути все
      </Button>
    </div>
  );
}
