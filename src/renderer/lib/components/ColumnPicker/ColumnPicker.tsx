import { Button, Checkbox, Flex, Popover } from 'antd';
import { TableOutlined } from '@ant-design/icons';
import { useColumnVisibility } from '../../use-column-visibility';

export type ColumnChoice = {
  readonly key: string;
  readonly label: string;
};

type ColumnPickerProps = {
  readonly tableId: string;
  readonly columns: readonly ColumnChoice[];
};

/**
 * A «Колонки» button with a checkbox per column of the table `tableId`. It carries no layout of
 * its own: the screen places it wherever it belongs. The table applies the choice through
 * `useVisibleColumns` with the same `tableId`; the last visible column cannot be unchecked.
 */
export function ColumnPicker({ tableId, columns }: ColumnPickerProps) {
  const { hiddenKeys, setColumnShown, showAllColumns } = useColumnVisibility(tableId);
  const shownCount = columns.filter((column) => !hiddenKeys.has(column.key)).length;

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      content={
        <Flex vertical gap="small">
          {columns.map((column) => {
            const shown = !hiddenKeys.has(column.key);
            return (
              <Checkbox
                key={column.key}
                checked={shown}
                disabled={shown && shownCount === 1}
                onChange={(event) => setColumnShown(column.key, event.target.checked)}
              >
                {column.label}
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
