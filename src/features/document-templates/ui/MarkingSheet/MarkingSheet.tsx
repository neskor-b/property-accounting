import { Button, Dropdown, Typography } from 'antd';
import type { ReactNode } from 'react';
import type { TemplateMarkingBlockDto, TemplateMarkingViewDto } from '../../../../shared/contracts';
import type { TemplateLayoutRequest } from '../../../../shared/schemas';
import type { SelectionAddressResult } from '../../model/selection-address';
import { selectionToAddress } from '../../model/selection-address';
import type { TextAddress } from '../../model/layout-draft';
import styles from './MarkingSheet.module.css';

type Mark = TemplateLayoutRequest['marks'][number];

function markLabel(mark: Mark, layout: TemplateLayoutRequest): string {
  const target = mark.target;
  if ('field' in target) return layout.fields.find((field) => field.key === target.field)?.label ?? target.field;
  const list = layout.lists.find((entry) => entry.key === target.list);
  return list?.columns.find((column) => column.key === target.column)?.label ?? target.column;
}

function paragraphContent(block: Extract<TemplateMarkingBlockDto, { kind: 'PARAGRAPH' }>, layout: TemplateLayoutRequest, onMarkEdit: (mark: Mark) => void, onMarkRemove: (at: TextAddress) => void): ReactNode[] {
  const marks = layout.marks.filter((mark) => mark.at.paragraph === block.paragraph);
  return block.segments.flatMap((segment, segmentIndex) => {
    const beginning = segment.offset;
    const finish = beginning + segment.text.length;
    const cuts = new Set([beginning, finish]);
    for (const mark of marks) {
      if (mark.at.start > beginning && mark.at.start < finish) cuts.add(mark.at.start);
      if (mark.at.end > beginning && mark.at.end < finish) cuts.add(mark.at.end);
    }
    const offsets = [...cuts].sort((a, b) => a - b);
    return offsets.slice(0, -1).map((start, pieceIndex) => {
      const end = offsets[pieceIndex + 1];
      const mark = marks.find(({ at }) => at.start < end && start < at.end);
      const text = segment.text.slice(start - beginning, end - beginning);
      const className = [segment.bold && styles.bold, segment.italic && styles.italic, segment.underline && styles.underline, mark && styles.marked].filter(Boolean).join(' ');
      const markStart = mark ? Math.max(start, mark.at.start) : undefined;
      const markEnd = mark ? Math.min(end, mark.at.end) : undefined;
      return mark ? (
        <Dropdown key={`${segmentIndex}-${start}`} trigger={['click']} menu={{ items: [
          ...('field' in mark.target ? [{ key: 'edit', label: 'Змінити поле', onClick: () => onMarkEdit(mark) }] : []),
          { key: 'remove', label: 'Зняти розмітку', onClick: () => onMarkRemove(mark.at) },
        ] }}>
          <span data-paragraph={block.paragraph} data-offset={start} data-mark-start={markStart} data-mark-end={markEnd} data-label={start === mark.at.start ? markLabel(mark, layout) : undefined} className={className} role="button" tabIndex={0} aria-label={`Розмітка: ${markLabel(mark, layout)}. ${text}`} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.currentTarget.click(); }}>{text}</span>
        </Dropdown>
      ) : <span key={`${segmentIndex}-${start}`} data-paragraph={block.paragraph} data-offset={start} className={className}>{text}</span>;
    });
  });
}

export function MarkingSheet({ view, layout, onSelection, onMarkEdit, onMarkRemove, onEmptyParagraph }: {
  readonly view: TemplateMarkingViewDto;
  readonly layout: TemplateLayoutRequest;
  readonly onSelection: (result: SelectionAddressResult | null, text: string) => void;
  readonly onMarkEdit: (mark: Mark) => void;
  readonly onMarkRemove: (at: TextAddress) => void;
  readonly onEmptyParagraph: (at: TextAddress) => void;
}) {
  function renderBlock(block: TemplateMarkingBlockDto, key: string): ReactNode {
    if (block.kind === 'TABLE') return (
      <table key={key} className={styles.table}>
        <tbody>{block.rows.map((row, rowIndex) => (
          <tr key={rowIndex}>{row.cells.map((cell, cellIndex) => (
            <td key={cellIndex}>{cell.blocks.map((nested, nestedIndex) => renderBlock(nested, `${key}-${rowIndex}-${cellIndex}-${nestedIndex}`))}</td>
          ))}</tr>
        ))}</tbody>
      </table>
    );
    const emptyMark = layout.marks.find((mark) => mark.at.paragraph === block.paragraph && mark.at.start === 0 && mark.at.end === 0);
    return (
      <div key={key} className={styles.paragraphBlock}>
        <p data-paragraph-root={block.paragraph} className={`${styles.paragraph} ${styles[block.align]} ${block.numbered ? styles.numbered : ''}`}>
          {paragraphContent(block, layout, onMarkEdit, onMarkRemove)}
          {emptyMark ? (
            <Dropdown trigger={['click']} menu={{ items: [
              ...('field' in emptyMark.target ? [{ key: 'edit', label: 'Змінити поле', onClick: () => onMarkEdit(emptyMark) }] : []),
              { key: 'remove', label: 'Зняти розмітку', onClick: () => onMarkRemove(emptyMark.at) },
            ] }}>
              <span className={styles.marked} data-paragraph={block.paragraph} data-offset={0} data-mark-start={0} data-mark-end={0} data-label={markLabel(emptyMark, layout)} role="button" tabIndex={0} aria-label={`Розмітка порожнього абзацу: ${markLabel(emptyMark, layout)}`} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.currentTarget.click(); }} />
            </Dropdown>
          ) : null}
        </p>
        {block.segments.every((segment) => segment.text.length === 0) && !emptyMark ? (
          <Button size="small" type="link" onClick={() => onEmptyParagraph({ paragraph: block.paragraph, start: 0, end: 0 })}>
            Позначити порожній абзац
          </Button>
        ) : null}
        {block.textBoxes.map((textBox, boxIndex) => (
          <div key={boxIndex} className={styles.textBox}>{textBox.map((nested, nestedIndex) => renderBlock(nested, `${key}-box-${boxIndex}-${nestedIndex}`))}</div>
        ))}
      </div>
    );
  }

  function selectionChanged(): void {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      onSelection(null, '');
      return;
    }
    onSelection(selectionToAddress(selection), selection.toString());
  }

  return (
    <section className={styles.sheet} aria-label="Аркуш шаблону" onMouseUp={selectionChanged} onKeyUp={selectionChanged}>
      {view.blocks.map((block, index) => renderBlock(block, `${index}`))}
      {view.notices.map((notice, index) => <Typography.Text key={index} type="secondary" className={styles.notice}>{notice}</Typography.Text>)}
    </section>
  );
}
