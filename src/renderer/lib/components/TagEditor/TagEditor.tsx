import { PlusOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Form, Input, Tag } from 'antd';
import { useState, type KeyboardEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { tagColor } from '../../tag-color';
import styles from './TagEditor.module.css';

/**
 * Mirror of the domain thresholds `MAX_TAG_LABEL_LENGTH` and `MAX_TAGS_PER_RECORD`.
 * Renderer features do not import the domain zone, so the number is repeated deliberately, the
 * same way `quantityScale = 1000` is repeated in `format-quantity.ts`. This is quick feedback;
 * the domain still performs the authoritative check.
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

function buildTagDraftSchema(existingLabels: readonly string[]) {
  return z.object({
    label: z
      .string()
      .transform((value) => value.replace(/\s+/gu, ' ').trim())
      .refine((value) => value.length <= maxLabelLength, {
        message: `Позначка має містити не більш як ${maxLabelLength} символи`,
      })
      .refine(
        (value) =>
          value.length === 0 ||
          !existingLabels.some((existing) => fold(existing) === fold(value)),
        { message: 'Така позначка вже є на цьому записі' },
      ),
  });
}

type TagDraftInput = z.input<ReturnType<typeof buildTagDraftSchema>>;
type TagDraftValues = z.output<ReturnType<typeof buildTagDraftSchema>>;

export function TagEditor({ value, onChange, disabled = false }: TagEditorProps) {
  const [editing, setEditing] = useState(false);
  const {
    control,
    formState: { errors },
    handleSubmit,
    reset,
  } = useForm<TagDraftInput, undefined, TagDraftValues>({
    resolver: zodResolver(buildTagDraftSchema(value)),
    defaultValues: { label: '' },
  });

  const stopEditing = () => {
    reset({ label: '' });
    setEditing(false);
  };

  const commit = handleSubmit(({ label }) => {
    if (disabled || value.length >= maxTags) {
      return;
    }
    if (label.length === 0) {
      stopEditing();
      return;
    }
    onChange([...value, label]);
    stopEditing();
  });

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commit();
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
          <Form.Item
            className={styles.field}
            validateStatus={errors.label ? 'error' : undefined}
            help={errors.label?.message}
          >
            <Controller
              name="label"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  autoFocus
                  size="small"
                  className={styles.input}
                  maxLength={maxLabelLength}
                  disabled={disabled}
                  aria-label="Текст нової позначки"
                  onKeyDown={onKeyDown}
                  onBlur={() => {
                    field.onBlur();
                    void commit();
                  }}
                />
              )}
            />
          </Form.Item>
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
    </div>
  );
}
