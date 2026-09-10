import { PlusOutlined } from '@ant-design/icons';
import { Button, Input, Tag, Typography } from 'antd';
import { useId, useState, type KeyboardEvent } from 'react';
import { tagColor } from '../../utils/tag-color';
import styles from './TagEditor.module.css';

/**
 * Дзеркало доменних порогів `MAX_TAG_LABEL_LENGTH` і `MAX_TAGS_PER_RECORD`.
 * Фічі рендерера доменну зону не імпортують, тому число повторене свідомо — так
 * само, як `quantityScale = 1000` повторений у `format-quantity.ts`. Це швидкий
 * відгук; авторитетну перевірку однаково робить домен.
 */
const maxLabelLength = 24;
const maxTags = 6;

type TagEditorProps = {
  readonly value: readonly string[];
  readonly onChange: (next: readonly string[]) => void;
  readonly disabled?: boolean;
};

function fold(label: string): string {
  return label.toLocaleLowerCase('uk-UA');
}

export function TagEditor({ value, onChange, disabled = false }: TagEditorProps) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const duplicateMessageId = useId();

  const candidate = draft.replace(/\s+/gu, ' ').trim();
  const duplicate = candidate.length > 0 && value.some((label) => fold(label) === fold(candidate));

  const stopEditing = () => {
    setDraft('');
    setEditing(false);
  };

  const commit = () => {
    if (disabled || duplicate || value.length >= maxTags) {
      return;
    }
    if (candidate.length === 0) {
      stopEditing();
      return;
    }
    onChange([...value, candidate]);
    stopEditing();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      stopEditing();
    }
  };

  return (
    <div className={styles.editor}>
      <span className={styles.chips} aria-label="Позначки">
        {value.map((label) => (
          <Tag
            key={label}
            color={tagColor(label)}
            className={styles.chip}
            closable={disabled ? false : { 'aria-label': `Прибрати позначку «${label}»` }}
            onClose={(event) => {
              event.preventDefault();
              if (!disabled) {
                onChange(value.filter((existing) => existing !== label));
              }
            }}
          >
            {label}
          </Tag>
        ))}
        {editing ? (
          <Input
            autoFocus
            size="small"
            className={styles.input}
            maxLength={maxLabelLength}
            value={draft}
            disabled={disabled}
            aria-label="Текст нової позначки"
            aria-invalid={duplicate}
            aria-describedby={duplicate ? duplicateMessageId : undefined}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={commit}
          />
        ) : null}
        {!editing && !disabled && value.length < maxTags ? (
          <Button
            type="dashed"
            size="small"
            icon={<PlusOutlined aria-hidden="true" />}
            aria-label="Додати позначку"
            onClick={() => setEditing(true)}
          >
            Позначка
          </Button>
        ) : null}
      </span>
      {duplicate ? (
        <Typography.Text id={duplicateMessageId} type="secondary" aria-live="polite">
          Така позначка вже є на цьому записі
        </Typography.Text>
      ) : null}
    </div>
  );
}
