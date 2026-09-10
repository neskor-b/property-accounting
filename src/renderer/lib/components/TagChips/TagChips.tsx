import { Popover, Tag } from 'antd';
import { tagColor } from '../../utils/tag-color';
import styles from './TagChips.module.css';

type TagChipsProps = {
  readonly labels: readonly string[];
  /** Скільки чіпів показати до згортання. `Infinity` — показати всі. */
  readonly maxVisible?: number;
};

function chip(label: string) {
  return (
    <Tag key={label} color={tagColor(label)} className={styles.chip}>
      {label}
    </Tag>
  );
}

export function TagChips({ labels, maxVisible = 3 }: TagChipsProps) {
  if (labels.length === 0) {
    return <span aria-label="Позначок немає">—</span>;
  }

  const visible = labels.slice(0, maxVisible);
  const hidden = labels.slice(maxVisible);

  return (
    <span className={styles.chips} aria-label="Позначки">
      {visible.map((label) => chip(label))}
      {hidden.length > 0 ? (
        <Popover
          content={<span className={styles.chips}>{hidden.map((label) => chip(label))}</span>}
          trigger={['hover', 'focus']}
        >
          <Tag className={styles.chip} tabIndex={0} aria-label={`Ще позначок: ${hidden.length}`}>
            +{hidden.length}
          </Tag>
        </Popover>
      ) : null}
    </span>
  );
}
