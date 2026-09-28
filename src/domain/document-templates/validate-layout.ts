import { err, ok, type Result } from '../result';
import type {
  DocumentStructure,
  LayoutFormatError,
  LayoutViolation,
  Repeat,
  TemplateLayout,
} from './layout';

function validIndex(value: number, length: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value < length;
}

function repeatParagraphs(repeat: Repeat, structure: DocumentStructure): Set<number> | undefined {
  if (repeat.kind === 'PARAGRAPHS') {
    if (!validIndex(repeat.firstParagraph, structure.paragraphs.length)
      || !validIndex(repeat.lastParagraph, structure.paragraphs.length)
      || repeat.firstParagraph > repeat.lastParagraph) return undefined;
    return new Set(Array.from(
      { length: repeat.lastParagraph - repeat.firstParagraph + 1 },
      (_, offset) => repeat.firstParagraph + offset,
    ));
  }
  const row = structure.tables[repeat.table]?.rows[repeat.row];
  if (!row) return undefined;
  const paragraphs = row.cells.flatMap((cell) => cell.paragraphs);
  if (paragraphs.some((paragraph) => !validIndex(paragraph, structure.paragraphs.length))) return undefined;
  return new Set(paragraphs);
}

export function validateLayout(
  layout: TemplateLayout,
  structure: DocumentStructure,
): Result<TemplateLayout, LayoutFormatError> {
  const violations: LayoutViolation[] = [];
  const fields = new Set<string>();
  const lists = new Map(layout.lists.map((list) => [list.key, list]));
  const keys = new Set<string>();

  for (const field of layout.fields) {
    if (keys.has(field.key)) violations.push({ rule: 'DUPLICATE_KEY', field: field.key });
    keys.add(field.key);
    fields.add(field.key);
    if (!field.label.trim()) violations.push({ rule: 'EMPTY_LABEL', field: field.key });
  }
  for (const list of layout.lists) {
    if (keys.has(list.key)) violations.push({ rule: 'DUPLICATE_KEY', list: list.key });
    keys.add(list.key);
    if (!list.label.trim()) violations.push({ rule: 'EMPTY_LABEL', list: list.key });
    let autoNumberCount = 0;
    for (const column of list.columns) {
      if (keys.has(column.key)) violations.push({ rule: 'DUPLICATE_KEY', list: list.key });
      keys.add(column.key);
      if (!column.label.trim()) violations.push({ rule: 'EMPTY_LABEL', list: list.key });
      if (column.autoNumber) {
        autoNumberCount += 1;
        if (!layout.marks.some((mark) => 'list' in mark.target
          && mark.target.list === list.key && mark.target.column === column.key)) {
          violations.push({ rule: 'AUTO_NUMBER_COLUMN_MARKED_NOWHERE', list: list.key });
        }
      }
    }
    if (autoNumberCount > 1) violations.push({ rule: 'MULTIPLE_AUTO_NUMBER_COLUMNS', list: list.key });
    if (!layout.repeats.some((repeat) => repeat.list === list.key)) {
      violations.push({ rule: 'LIST_WITHOUT_REPEAT', list: list.key });
    }
  }

  const repeatSets = layout.repeats.map((repeat) => repeatParagraphs(repeat, structure));
  layout.repeats.forEach((repeat, index) => {
    if (!lists.has(repeat.list)) violations.push({ rule: 'UNKNOWN_TARGET', list: repeat.list });
    if (!repeatSets[index]) violations.push({ rule: 'REPEAT_OUT_OF_RANGE', list: repeat.list });
    if (repeat.kind === 'TABLE_ROW') {
      const rowCount = structure.tables[repeat.table]?.rows.length ?? 0;
      for (const removed of repeat.removeRows) {
        if (removed === repeat.row) violations.push({ rule: 'EXAMPLE_ROW_REMOVED', list: repeat.list });
        else if (!validIndex(removed, rowCount)) {
          violations.push({ rule: 'REMOVED_ROW_FROM_OTHER_TABLE', list: repeat.list });
        } else {
          const removedParagraphs = structure.tables[repeat.table].rows[removed].cells
            .flatMap((cell) => cell.paragraphs);
          const removesAnotherExample = layout.repeats.some((other, otherIndex) => otherIndex !== index
            && ((other.kind === 'TABLE_ROW' && other.table === repeat.table && other.row === removed)
              || removedParagraphs.some((paragraph) => repeatSets[otherIndex]?.has(paragraph))));
          if (removesAnotherExample) violations.push({ rule: 'EXAMPLE_ROW_REMOVED', list: repeat.list });
        }
      }
    } else {
      for (const removed of repeat.removeParagraphs) {
        if (removed >= repeat.firstParagraph && removed <= repeat.lastParagraph) {
          violations.push({ rule: 'EXAMPLE_ROW_REMOVED', list: repeat.list, paragraph: removed });
        } else if (!validIndex(removed, structure.paragraphs.length)) {
          violations.push({ rule: 'REPEAT_OUT_OF_RANGE', list: repeat.list, paragraph: removed });
        } else if (repeatSets.some((paragraphs, otherIndex) => otherIndex !== index
          && paragraphs?.has(removed))) {
          violations.push({ rule: 'EXAMPLE_ROW_REMOVED', list: repeat.list, paragraph: removed });
        }
      }
    }
    const occupied = repeatSets[index];
    if (!occupied) return;
    for (let previous = 0; previous < index; previous += 1) {
      const previousOccupied = repeatSets[previous];
      if (previousOccupied && [...occupied].some((paragraph) => previousOccupied.has(paragraph))) {
        violations.push({ rule: 'REPEATS_OVERLAP', list: repeat.list });
      }
    }
  });

  layout.marks.forEach((mark, index) => {
    const { paragraph, start, end } = mark.at;
    const paragraphRecord = structure.paragraphs[paragraph];
    const field = 'field' in mark.target ? mark.target.field : undefined;
    const list = 'list' in mark.target ? mark.target.list : undefined;
    const context = { field, list, paragraph };
    const inRange = paragraphRecord && validIndex(paragraph, structure.paragraphs.length)
      && Number.isSafeInteger(start) && Number.isSafeInteger(end)
      && start >= 0 && end >= 0 && start <= paragraphRecord.textLength && end <= paragraphRecord.textLength;
    if (!inRange) violations.push({ rule: 'RANGE_OUTSIDE_PARAGRAPH', ...context });
    if (start >= end && !(start === 0 && end === 0 && paragraphRecord?.textLength === 0)) {
      violations.push({ rule: 'EMPTY_RANGE', ...context });
    }
    for (let previous = 0; previous < index; previous += 1) {
      const earlier = layout.marks[previous].at;
      if (earlier.paragraph === paragraph
        && ((start === end && earlier.start === earlier.end && start === earlier.start)
          || (start < earlier.end && earlier.start < end))) {
        violations.push({ rule: 'MARKS_OVERLAP', ...context });
      }
    }
    const enclosing = layout.repeats.filter((_, repeatIndex) => repeatSets[repeatIndex]?.has(paragraph));
    if (field !== undefined) {
      if (!fields.has(field)) violations.push({ rule: 'UNKNOWN_TARGET', ...context });
      if (enclosing.length > 0) violations.push({ rule: 'FIELD_INSIDE_REPEAT', ...context });
    } else if ('list' in mark.target) {
      const target = mark.target;
      const column = lists.get(target.list)?.columns.some((candidate) => candidate.key === target.column);
      if (!column) violations.push({ rule: 'UNKNOWN_TARGET', ...context });
      if (!enclosing.some((repeat) => repeat.list === list)) {
        violations.push({ rule: 'COLUMN_OUTSIDE_ITS_REPEAT', ...context });
      }
    }
  });

  return violations.length === 0
    ? ok(layout)
    : err({ code: 'TEMPLATE_LAYOUT_INVALID', message: 'Розмітка шаблону містить помилки', violations });
}
