import { Button, Checkbox, Flex, Popover } from 'antd';
import { TableOutlined } from '@ant-design/icons';
import type { TableColumns } from '../../table-columns';
import { useColumnVisibility } from '../../use-column-visibility';

type ColumnPickerProps = {
  readonly table: TableColumns;
};

/**
 * A «Колонки» button with a checkbox per column listed in `table`. It carries no layout of its
 * own: the screen places it wherever it belongs. The table applies the choice through
 * `useVisibleColumns` with the same `table`; the last visible column cannot be unchecked.
 */
export function ColumnPicker({ table }: ColumnPickerProps) {
  const { hiddenKeys, setColumnShown, showAllColumns } = useColumnVisibility(table);
  const choices = Object.entries(table.labels);
  const shownCount = choices.filter(([key]) => !hiddenKeys.has(key)).length;

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      content={
        <Flex vertical gap="small">
          {choices.map(([key, label]) => {
            const shown = !hiddenKeys.has(key);
            return (
              <Checkbox
                key={key}
                checked={shown}
                disabled={shown && shownCount === 1}
                onChange={(event) => setColumnShown(key, event.target.checked)}
              >
                {label}
              </Checkbox>
            );
          })}
          <Button
            type="link"
            size="small"
            disabled={hiddenKeys.size === 0}
            onClick={showAllColumns}
            style={{ alignSelf: 'flex-start', paddingInline: 0 }}
          >
            Показати всі
          </Button>
        </Flex>
      }
    >
      <Button icon={<TableOutlined aria-hidden="true" />}>Колонки</Button>
    </Popover>
  );
}
