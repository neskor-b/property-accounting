import type {
  MergeAnalysisDto,
  MergeConflictDto,
  MergeRowDto,
  MergeValueDto,
} from '../../../shared/data-merge/contract';
import type { PublicErrorCode } from '../../../shared/ipc/result';
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';

/** Source id of the working database in a conflict's versions. */
const WORKING_SOURCE_ID = 'WORKING';

/** The kind of record a conflict is about, by the table that holds it. */
const rootLabels: Readonly<Record<string, string>> = {
  locations: 'Місце зберігання',
  responsible_people: 'Відповідальна особа',
  responsible_person_attributes: 'Реквізит особи',
  accounting_books: 'Книга обліку',
  document_registers: 'Журнал реєстрації',
  statuses: 'Статус',
  inventory_categories: 'Категорія майна',
  inventory_sources: 'Джерело майна',
  document_types: 'Тип документа',
  operation_types: 'Тип операції',
  document_templates: 'Шаблон документа',
  inventory_items: 'Майно',
  documents: 'Документ',
  operations: 'Операція',
  generated_documents: 'Сформований документ',
};

/** The plural heading of a group of conflicts about one kind of record. */
const rootGroupLabels: Readonly<Record<string, string>> = {
  locations: 'Місця зберігання',
  responsible_people: 'Відповідальні особи',
  responsible_person_attributes: 'Реквізити осіб',
  accounting_books: 'Книги обліку',
  document_registers: 'Журнали реєстрації',
  statuses: 'Статуси',
  inventory_categories: 'Категорії майна',
  inventory_sources: 'Джерела майна',
  document_types: 'Типи документів',
  operation_types: 'Типи операцій',
  document_templates: 'Шаблони документів',
  inventory_items: 'Майно',
  documents: 'Документи',
  operations: 'Операції',
  generated_documents: 'Сформовані документи',
};

const columnLabels: Readonly<Record<string, string>> = {
  name: 'Назва',
  nomenclature_number: 'Номенклатурний номер',
  inventory_number: 'Інвентарний номер',
  unit: 'Одиниця',
  unit_price_minor: 'Ціна, коп.',
  number: 'Номер',
  document_date: 'Дата документа',
  note: 'Примітка',
  state: 'Стан',
  operation_date: 'Дата операції',
  is_active: 'Активний',
  is_signed: 'Підписаний',
  sheet: 'Аркуш',
  created_at: 'Створено',
  updated_at: 'Змінено',
  source_file_name: 'Файл шаблону',
  source_bytes: 'Вміст шаблону',
  source_sha256: 'Контрольна сума шаблону',
  title: 'Заголовок',
  file_name: 'Файл',
  file_bytes: 'Вміст файлу',
  causes_movement: 'Спричиняє рух',
  requires_number: 'Потребує номера',
  requires_document_date: 'Потребує дати',
  requires_register: 'Потребує журналу',
  requires_register_entry_number: 'Потребує номера запису',
  primitive: 'Механізм руху',
  status_id: 'Статус',
  document_type_id: 'Тип документа',
  operation_type_id: 'Тип операції',
  book_id: 'Книга обліку',
  register_id: 'Журнал реєстрації',
  name_folded: 'Назва (для порівняння)',
};

export function mergeRootLabel(root: string): string {
  return rootLabels[root] ?? root;
}

export function mergeRootGroupLabel(root: string): string {
  return rootGroupLabels[root] ?? root;
}

export function mergeColumnLabel(column: string): string {
  return columnLabels[column] ?? column;
}

/** A value for a cell: an empty value reads «—». */
export function mergeValueText(value: MergeValueDto | undefined): string {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

/** What names a record on screen: the most recognisable column the row has. */
export function mergeEntityTitle(row: MergeRowDto): string {
  const number = row['nomenclature_number'];
  const name = row['name'] ?? row['title'];
  if (number !== undefined && number !== null && name !== undefined && name !== null) {
    return `№ ${String(number)} · ${String(name)}`;
  }
  const best = name ?? row['number'] ?? row['nomenclature_number'] ?? row['id'];
  return mergeValueText(best);
}

/** The title of a conflict's subject, taken from its first version. */
export function mergeConflictTitle(conflict: MergeConflictDto): string {
  const versions = conflict.kind === 'VERSIONS' ? conflict.versions : conflict.members[0]!.versions;
  return mergeEntityTitle(versions[0]!.rootRow);
}

/** «Робоча база» or the name of a copy file. */
export function mergeSourceLabel(analysis: MergeAnalysisDto, sourceId: string): string {
  if (sourceId === WORKING_SOURCE_ID) return 'Робоча база';
  return analysis.sources.find((source) => source.path === sourceId)?.fileName ?? sourceId;
}

export function mergeSourcesLabel(
  analysis: MergeAnalysisDto,
  sourceIds: readonly string[],
): string {
  return sourceIds.map((sourceId) => mergeSourceLabel(analysis, sourceId)).join(', ');
}

type MergeFailureCode = Extract<PublicErrorCode, `MERGE_${string}`>;

/** The toast title of each refusal of the merge; the reason itself is the refusal's own message. */
const mergeFailureTitles: Readonly<Record<MergeFailureCode, string>> = {
  MERGE_SOURCE_INVALID: 'Копію не вдалося прочитати',
  MERGE_SCHEMA_UNSUPPORTED: 'Копія несумісна з цією версією застосунку',
  MERGE_SOURCE_CHANGED: 'Файл копії змінився після аналізу',
  MERGE_DECISIONS_INCOMPLETE: 'Не всі розбіжності вирішено',
  MERGE_DECISIONS_INVALID: 'Рішення більше не відповідають копіям',
  MERGE_RESULT_INVALID: 'Обʼєднання відхилено, базу не змінено',
};

export function mergeFailureTitle(error: unknown, fallback: string): string {
  const code = publicErrorOf(error, fallback)?.code;
  return code !== undefined && code in mergeFailureTitles
    ? mergeFailureTitles[code as MergeFailureCode]
    : fallback;
}

/** The standing note about deletions, shown wherever the user decides what to merge. */
export const MERGE_DELETIONS_NOTE =
  'Видалені записи не переносяться: запис, видалений в одній копії, повернеться з іншої.';
