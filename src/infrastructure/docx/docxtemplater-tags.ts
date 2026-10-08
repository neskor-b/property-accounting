import Docxtemplater from 'docxtemplater';
import InspectModule from 'docxtemplater/js/inspect-module';
import PizZip from 'pizzip';
import { err, ok, type Result } from '../../domain/result';
import type { TemplateMarkupError, TemplateTag } from '../../domain/document-templates';
import type { TemplateSourceError } from '../../application/ports/docx-template-engine';

type StructuredTag = {
  type?: string;
  module?: string;
  inverted?: boolean;
  value?: string;
  raw?: string;
  subparsed?: readonly StructuredTag[];
};

type SyntaxErrorProperties = { id?: string; xtag?: string };

const sourceFailure: TemplateSourceError = {
  code: 'TEMPLATE_SOURCE_UNREADABLE',
  message: 'Не вдалося прочитати файл шаблону DOCX',
};

function explanation(properties: SyntaxErrorProperties): string {
  switch (properties.id) {
    case 'unclosed_tag':
      return 'Мітку не закрито: бракує `}`';
    case 'unopened_tag':
      return 'Зайва `}` без відкривальної `{`';
    case 'unclosed_loop':
      return 'Список відкрито, але не закрито: бракує `{/назва}`';
    case 'unopened_loop':
      return 'Список закрито, але не відкрито: бракує `{#назва}`';
    case 'closing_tag_does_not_match_opening_tag':
      return 'Назва в `{/…}` не збігається з `{#…}`';
    case 'loop_position_invalid':
      return 'Мітки початку й кінця списку розташовано в несумісних частинах документа або таблиці';
    case 'unbalanced_loop_tags':
      return 'Мітки початку й кінця списку не збалансовано';
    case 'duplicate_open_tag':
    case 'duplicate_close_tag':
      return 'Подвоєна дужка `{{` або `}}`';
    default:
      return 'Помилка розмітки: перевірте парні мітки та їхнє розташування в документі';
  }
}

function syntaxFailure(cause: unknown): TemplateMarkupError | null {
  if (typeof cause !== 'object' || cause === null || !('properties' in cause)) return null;
  const properties = cause.properties as { errors?: unknown };
  if (!Array.isArray(properties.errors)) return null;
  return {
    code: 'TEMPLATE_MARKUP_INVALID',
    message: 'Розмітка шаблону містить помилки',
    issues: properties.errors.map((failure: { properties?: SyntaxErrorProperties }) => {
      const details = failure.properties ?? {};
      return {
        tag: details.xtag ?? '',
        problem: 'SYNTAX' as const,
        explanation: explanation(details),
      };
    }),
  };
}

function toTemplateTag(part: StructuredTag): TemplateTag {
  const name = part.value ?? '';
  const raw = part.raw ?? name;
  const children = (part.subparsed ?? []).map(toTemplateTag);
  if (name === '.') return { kind: 'UNSUPPORTED', name, raw, children };
  if (part.type === 'placeholder' && !part.module) return { kind: 'FIELD', name, raw, children };
  if (part.type === 'placeholder' && part.module === 'loop' && !part.inverted)
    return { kind: 'LIST', name, raw, children };
  return { kind: 'UNSUPPORTED', name, raw, children };
}

export function readTemplateTags(
  bytes: Uint8Array,
): Result<readonly TemplateTag[], TemplateSourceError | TemplateMarkupError> {
  let zip: PizZip;
  try {
    zip = new PizZip(bytes);
    if (!zip.file('word/document.xml')) return err(sourceFailure);
  } catch {
    return err(sourceFailure);
  }
  try {
    const inspect = new InspectModule();
    new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
      errorLogging: false,
      modules: [inspect],
    });
    const parts = inspect.getTemplatedFiles().sort((left, right) => {
      if (left === 'word/document.xml') return -1;
      if (right === 'word/document.xml') return 1;
      return left.localeCompare(right);
    });
    return ok(
      parts.flatMap((file) =>
        inspect.getStructuredTags(file).map((part) => toTemplateTag(part as StructuredTag)),
      ),
    );
  } catch (cause) {
    return err(syntaxFailure(cause) ?? sourceFailure);
  }
}
