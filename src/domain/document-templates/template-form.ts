import { err, ok, type Result } from '../result';

export type TemplateTag = {
  kind: 'FIELD' | 'LIST' | 'UNSUPPORTED';
  name: string;
  raw: string;
  children: readonly TemplateTag[];
};

export type TemplateForm = {
  fields: readonly string[];
  lists: readonly { name: string; columns: readonly string[] }[];
};

export type MarkupProblem =
  'SYNTAX' | 'UNSUPPORTED_TAG' | 'NESTED_LIST' | 'NAME_USED_AS_FIELD_AND_LIST' | 'NO_TAGS';
export type TemplateMarkupError = {
  code: 'TEMPLATE_MARKUP_INVALID';
  message: string;
  issues: readonly { tag: string; problem: MarkupProblem; explanation: string }[];
};

const unsupportedExplanation = (raw: string): string => {
  if (raw === '.') return 'Мітка {.} посилається на весь поточний контекст і не підтримується';
  if (raw === '#.') return 'Мітка {#.} посилається на весь поточний контекст і не підтримується';
  return 'Цей тип мітки не підтримується';
};

export function buildTemplateForm(
  tags: readonly TemplateTag[],
): Result<TemplateForm, TemplateMarkupError> {
  const fields: string[] = [];
  const fieldNames = new Set<string>();
  const lists = new Map<string, string[]>();
  const issues: TemplateMarkupError['issues'][number][] = [];

  function scanListChildren(
    children: readonly TemplateTag[],
    columns: string[],
    nested: boolean,
  ): void {
    for (const child of children) {
      if (child.kind === 'LIST') {
        issues.push({
          tag: child.raw,
          problem: 'NESTED_LIST',
          explanation: 'Списки не можна вкладати один в один',
        });
        scanListChildren(child.children, columns, true);
      } else if (child.kind === 'UNSUPPORTED') {
        issues.push({
          tag: child.raw,
          problem: 'UNSUPPORTED_TAG',
          explanation: unsupportedExplanation(child.raw),
        });
        scanListChildren(child.children, columns, true);
      } else if (!nested && !columns.includes(child.name)) {
        columns.push(child.name);
      }
    }
  }

  for (const tag of tags) {
    if (tag.kind === 'UNSUPPORTED') {
      issues.push({
        tag: tag.raw,
        problem: 'UNSUPPORTED_TAG',
        explanation: unsupportedExplanation(tag.raw),
      });
      scanListChildren(tag.children, [], true);
      continue;
    }
    if (tag.kind === 'FIELD') {
      if (lists.has(tag.name))
        issues.push({
          tag: tag.raw,
          problem: 'NAME_USED_AS_FIELD_AND_LIST',
          explanation: 'Назву використано і як поле, і як список',
        });
      if (!fieldNames.has(tag.name)) {
        fields.push(tag.name);
        fieldNames.add(tag.name);
      }
      continue;
    }
    if (fieldNames.has(tag.name))
      issues.push({
        tag: tag.raw,
        problem: 'NAME_USED_AS_FIELD_AND_LIST',
        explanation: 'Назву використано і як поле, і як список',
      });
    let columns = lists.get(tag.name);
    if (!columns) {
      columns = [];
      lists.set(tag.name, columns);
    }
    scanListChildren(tag.children, columns, false);
  }

  if (tags.length === 0)
    issues.push({
      tag: '',
      problem: 'NO_TAGS',
      explanation: 'У документі немає жодної мітки. Додайте мітки у Word, наприклад {ПІБ}',
    });
  return issues.length > 0
    ? err({ code: 'TEMPLATE_MARKUP_INVALID', message: 'Розмітка шаблону містить помилки', issues })
    : ok({ fields, lists: [...lists].map(([name, columns]) => ({ name, columns })) });
}
