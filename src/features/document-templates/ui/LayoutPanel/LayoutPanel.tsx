import { Button, Empty, Space, Typography } from 'antd';
import type { DragEvent } from 'react';
import type { TemplateLayoutRequest } from '../../../../shared/schemas';
import styles from './LayoutPanel.module.css';

const kindLabel = { TEXT: 'Текст', MULTILINE_TEXT: 'Багаторядковий текст', DATE: 'Дата', NUMBER: 'Число' } as const;

function repeatLocation(repeat: TemplateLayoutRequest['repeats'][number]): string {
  if (repeat.kind === 'TABLE_ROW') return `Таблиця ${repeat.table + 1}, рядок ${repeat.row + 1}`;
  return repeat.firstParagraph === repeat.lastParagraph
    ? `Абзац ${repeat.firstParagraph + 1}`
    : `Абзаци ${repeat.firstParagraph + 1}–${repeat.lastParagraph + 1}`;
}

export function LayoutPanel({ layout, onEditField, onRemoveField, onReorder }: {
  readonly layout: TemplateLayoutRequest;
  readonly onEditField: (key: string) => void;
  readonly onRemoveField: (key: string) => void;
  readonly onReorder: (section: 'fields' | 'lists', from: number, to: number) => void;
}) {
  function startDrag(event: DragEvent, section: 'fields' | 'lists', index: number): void {
    event.dataTransfer.setData('text/plain', `${section}:${index}`);
    event.dataTransfer.effectAllowed = 'move';
  }
  function drop(event: DragEvent, section: 'fields' | 'lists', index: number): void {
    event.preventDefault();
    const [source, from] = event.dataTransfer.getData('text/plain').split(':');
    if (source === section && Number.isSafeInteger(Number(from))) onReorder(section, Number(from), index);
  }
  return (
    <aside className={styles.panel} aria-label="Розмітка шаблону">
      <Typography.Title level={4}>Поля</Typography.Title>
      {layout.fields.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Виділіть текст на аркуші, щоб додати поле" /> : null}
      <ol className={styles.entries}>
        {layout.fields.map((field, index) => (
          <li key={field.key} className={styles.entry} draggable onDragStart={(event) => startDrag(event, 'fields', index)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, 'fields', index)}>
            <div className={styles.entryHeading}><span className={styles.handle} aria-label="Перетягніть для зміни порядку">⋮⋮</span><strong>{field.label}</strong></div>
            <Typography.Text type="secondary">{kindLabel[field.kind]} · {layout.marks.filter((mark) => 'field' in mark.target && mark.target.field === field.key).length} місць</Typography.Text>
            <Space size="small">
              <Button size="small" type="link" disabled={index === 0} onClick={() => onReorder('fields', index, index - 1)}>Вище</Button>
              <Button size="small" type="link" disabled={index === layout.fields.length - 1} onClick={() => onReorder('fields', index, index + 1)}>Нижче</Button>
              <Button size="small" type="link" onClick={() => onEditField(field.key)}>Змінити</Button>
              <Button size="small" type="link" danger onClick={() => onRemoveField(field.key)}>Видалити</Button>
            </Space>
          </li>
        ))}
      </ol>
      <Typography.Title level={4}>Списки</Typography.Title>
      {layout.lists.length === 0 ? <Typography.Text type="secondary">Списків ще немає</Typography.Text> : null}
      <ol className={styles.entries}>
        {layout.lists.map((list, index) => (
          <li key={list.key} className={styles.entry} draggable onDragStart={(event) => startDrag(event, 'lists', index)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, 'lists', index)}>
            <div className={styles.entryHeading}><span className={styles.handle} aria-label="Перетягніть для зміни порядку">⋮⋮</span><strong>{list.label}</strong></div>
            <Typography.Text type="secondary">Колонки</Typography.Text>
            <ul className={styles.details}>
              {list.columns.map((column) => (
                <li key={column.key}>
                  {column.label} · {column.autoNumber ? 'Автонумерація' : kindLabel[column.kind]}
                  {' · '}{layout.marks.filter((mark) => 'list' in mark.target && mark.target.list === list.key && mark.target.column === column.key).length} місць
                </li>
              ))}
            </ul>
            <Typography.Text type="secondary">Місця в документі</Typography.Text>
            <ul className={styles.details}>
              {layout.repeats.filter((repeat) => repeat.list === list.key).map((repeat, repeatIndex) => (
                <li key={repeatIndex}>{repeatLocation(repeat)}</li>
              ))}
            </ul>
            <Space size="small">
              <Button size="small" type="link" disabled={index === 0} onClick={() => onReorder('lists', index, index - 1)}>Вище</Button>
              <Button size="small" type="link" disabled={index === layout.lists.length - 1} onClick={() => onReorder('lists', index, index + 1)}>Нижче</Button>
            </Space>
          </li>
        ))}
      </ol>
    </aside>
  );
}
