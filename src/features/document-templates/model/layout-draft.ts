import type { TemplateLayoutRequest } from '../../../shared/schemas';

export type TextAddress = TemplateLayoutRequest['marks'][number]['at'];
export type ValueKind = TemplateLayoutRequest['fields'][number]['kind'];
export type MarkTarget = TemplateLayoutRequest['marks'][number]['target'];

export type LayoutDraftAction =
  | { type: 'ADD_FIELD'; label: string; kind: ValueKind; marks: TextAddress[] }
  | { type: 'ADD_MARKS'; target: MarkTarget; marks: TextAddress[] }
  | { type: 'REMOVE_MARK'; at: TextAddress }
  | { type: 'UPDATE_FIELD'; key: string; label: string; kind: ValueKind }
  | { type: 'REMOVE_FIELD'; key: string }
  | { type: 'REORDER'; section: 'fields' | 'lists'; from: number; to: number };

function nextKey(prefix: 'f' | 'l' | 'c', layout: TemplateLayoutRequest): string {
  const used = new Set([
    ...layout.fields.map((field) => field.key),
    ...layout.lists.map((list) => list.key),
    ...layout.lists.flatMap((list) => list.columns.map((column) => column.key)),
  ]);
  let number = 1;
  while (used.has(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
}

export function nextFieldKey(layout: TemplateLayoutRequest): string { return nextKey('f', layout); }
export function nextListKey(layout: TemplateLayoutRequest): string { return nextKey('l', layout); }
export function nextColumnKey(layout: TemplateLayoutRequest): string { return nextKey('c', layout); }

export function addressesOverlap(a: TextAddress, b: TextAddress): boolean {
  return a.paragraph === b.paragraph && a.start < b.end && b.start < a.end;
}

function appendMarks(layout: TemplateLayoutRequest, target: MarkTarget, addresses: TextAddress[]): TemplateLayoutRequest {
  const marks = [...layout.marks];
  for (const at of addresses) {
    if (at.end < at.start || marks.some((mark) => addressesOverlap(mark.at, at)
      || (mark.at.paragraph === at.paragraph && mark.at.start === at.start && mark.at.end === at.end))) continue;
    marks.push({ at, target });
  }
  return { ...layout, marks };
}

export function layoutDraftReducer(layout: TemplateLayoutRequest, action: LayoutDraftAction): TemplateLayoutRequest {
  switch (action.type) {
    case 'ADD_FIELD': {
      const key = nextFieldKey(layout);
      return appendMarks({ ...layout, fields: [...layout.fields, { key, label: action.label, kind: action.kind, source: { kind: 'MANUAL' } }] }, { field: key }, action.marks);
    }
    case 'ADD_MARKS':
      return appendMarks(layout, action.target, action.marks);
    case 'REMOVE_MARK':
      return { ...layout, marks: layout.marks.filter(({ at }) => at.paragraph !== action.at.paragraph || at.start !== action.at.start || at.end !== action.at.end) };
    case 'UPDATE_FIELD':
      return { ...layout, fields: layout.fields.map((field) => field.key === action.key ? { ...field, label: action.label, kind: action.kind } : field) };
    case 'REMOVE_FIELD':
      return { ...layout, fields: layout.fields.filter((field) => field.key !== action.key), marks: layout.marks.filter((mark) => !('field' in mark.target) || mark.target.field !== action.key) };
    case 'REORDER': {
      const entries = [...layout[action.section]];
      if (action.from < 0 || action.from >= entries.length || action.to < 0 || action.to >= entries.length) return layout;
      const [entry] = entries.splice(action.from, 1);
      entries.splice(action.to, 0, entry);
      return { ...layout, [action.section]: entries };
    }
  }
}
