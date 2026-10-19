import { EditOutlined, ImportOutlined } from '@ant-design/icons';
import { Tag, Tooltip } from 'antd';
import { useFormContext, useWatch } from 'react-hook-form';
import {
  hasManualText,
  isOperationValue,
  type CellPath,
  type GenerationCell,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import styles from './GenerationForm.module.css';

type CellOrigin = 'OPERATION' | 'EDITED';

const origins: Readonly<
  Record<CellOrigin, { text: string; color: string; Icon: typeof ImportOutlined }>
> = {
  OPERATION: { text: 'з операції', color: 'blue', Icon: ImportOutlined },
  EDITED: { text: 'змінено вручну', color: 'gold', Icon: EditOutlined },
};

// A field-array removal notifies existing watchers before their cells unmount.
// Missing cells and empty operation values have no origin to display.
function originOf(cell: GenerationCell | undefined): CellOrigin | null {
  if (cell === undefined || cell.value.trim() === '') return null;
  if (isOperationValue(cell)) return 'OPERATION';
  return cell.fromOperation && hasManualText(cell) ? 'EDITED' : null;
}

type Props = {
  readonly path: CellPath;
  // `tag` beside a field label; `mark` in a table cell, where a full text would widen every column.
  readonly variant?: 'tag' | 'mark';
};

/**
 * Where the text of one cell came from (specification §8.8): «з операції» while it holds what the
 * operation put there, «змінено вручну» once it was edited, nothing otherwise. Reads the cell from
 * the surrounding `FormProvider` and re-renders only when that origin changes. The `mark` variant
 * is an icon that is focusable and named, so the origin is reachable without hover.
 */
export function OperationValueTag({ path, variant = 'tag' }: Props) {
  const { control } = useFormContext<GenerationFormValues>();
  const origin = useWatch({ control, name: path, compute: originOf });
  if (origin === null) return null;
  const { text, color, Icon } = origins[origin];
  if (variant === 'tag')
    return (
      <Tag bordered={false} color={color} style={{ marginInlineEnd: 0 }}>
        {text}
      </Tag>
    );
  return (
    <Tooltip title={text} trigger={['hover', 'focus']}>
      <span className={styles.originMark} role="img" aria-label={text} tabIndex={0}>
        <Icon aria-hidden="true" />
      </span>
    </Tooltip>
  );
}
