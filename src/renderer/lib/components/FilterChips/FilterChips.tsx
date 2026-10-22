import { CloseOutlined } from '@ant-design/icons';
import { Button, Flex, Tag } from 'antd';

type FilterChipsProps = {
  readonly chips: readonly {
    readonly key: string;
    readonly label: string;
    readonly onRemove: () => void;
  }[];
  readonly onClearAll: () => void;
};

export function FilterChips({ chips, onClearAll }: FilterChipsProps) {
  if (chips.length === 0) {
    return null;
  }

  return (
    <Flex gap={8} wrap="wrap" align="center">
      {chips.map((chip) => (
        <Tag
          key={chip.key}
          closable
          variant="outlined"
          onClose={chip.onRemove}
          closeIcon={<CloseOutlined aria-label="Видалити" />}
        >
          {chip.label}
        </Tag>
      ))}
      <Button
        type="link"
        onClick={onClearAll}
        size="small"
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        Скинути все
      </Button>
    </Flex>
  );
}
