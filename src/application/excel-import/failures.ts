import type { InventoryFailure } from '../inventory/failures';
import type { OperationFailure } from '../operations/failures';
import type { StorageFailure } from '../storage-failure';

export type ImportFileFailure = {
  readonly code: 'IMPORT_FILE_NOT_XLSX' | 'IMPORT_FILE_TOO_LARGE' | 'IMPORT_FILE_UNREADABLE';
  readonly message: string;
};

type ImportRefusal = {
  readonly code:
    | 'IMPORT_SHEET_NOT_FOUND'
    | 'IMPORT_TOO_MANY_ROWS'
    | 'IMPORT_REGISTRY_EMPTY'
    | 'IMPORT_OPERATION_TYPE_INVALID'
    | 'IMPORT_WRITE_OFF_TYPE_REQUIRED'
    | 'IMPORT_DECISION_STALE'
    | 'IMPORT_NOTHING_TO_IMPORT';
  readonly message: string;
};

/** Every typed failure a reconciliation or an import can return. */
export type ExcelImportFailure =
  | StorageFailure
  | InventoryFailure
  | OperationFailure
  | ImportFileFailure
  | ImportRefusal;

/** The refusals the use cases raise themselves, each with its stable code and screen message. */
export const importFailures = {
  fileUnreadable: {
    code: 'IMPORT_FILE_UNREADABLE',
    message: 'Не вдалося прочитати файл: він пошкоджений або не містить аркушів',
  },
  sheetNotFound: {
    code: 'IMPORT_SHEET_NOT_FOUND',
    message: 'Аркуша з такою назвою у файлі немає',
  },
  tooManyRows: {
    code: 'IMPORT_TOO_MANY_ROWS',
    message: 'У файлі забагато рядків: можна опрацювати до 5000 рядків даних',
  },
  registryEmpty: {
    code: 'IMPORT_REGISTRY_EMPTY',
    message: 'В обліку ще немає майна — звіряти нема з чим',
  },
  operationTypeInvalid: {
    code: 'IMPORT_OPERATION_TYPE_INVALID',
    message: 'Тип операції не підходить: потрібен активний тип із відповідним механізмом',
  },
  writeOffTypeRequired: {
    code: 'IMPORT_WRITE_OFF_TYPE_REQUIRED',
    message: 'Для приведення кількості до файла потрібен тип операції списання',
  },
  decisionStale: {
    code: 'IMPORT_DECISION_STALE',
    message: 'Дані змінилися, і частина рішень більше не діє. Перегляньте проблеми ще раз',
  },
  nothingToImport: {
    code: 'IMPORT_NOTHING_TO_IMPORT',
    message: 'Немає чого імпортувати: усі рядки пропущено або не змінюють облік',
  },
} as const satisfies Readonly<Record<string, ExcelImportFailure>>;
