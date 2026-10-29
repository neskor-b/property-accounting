import type {
  GenerationValuesError,
  ComputationFailure,
  TemplateMarkupError,
  TemplateRoleFailure,
} from '../../domain/document-templates';
import type { TemplateSourceError, TemplateRenderError } from './ports';
import type { CatalogValueOverflow, StorageFailure } from '../storage-failure';

/** Expected refusals of template setup and generation; unexpected defects propagate to IPC. */
export type TemplateFailure =
  | { code: 'INFLECTION_FAILED'; message: 'Не вдалося відмінити значення' }
  | StorageFailure
  | CatalogValueOverflow
  | TemplateSourceError
  | TemplateMarkupError
  | TemplateRenderError
  | GenerationValuesError
  | ComputationFailure
  | TemplateRoleFailure
  | {
      code:
        | 'TEMPLATE_SOURCE_NOT_DOCX'
        | 'TEMPLATE_SOURCE_TOO_LARGE'
        | 'TEMPLATE_NOT_FOUND'
        | 'GENERATED_DOCUMENT_NOT_FOUND'
        | 'FILE_OPEN_FAILED'
        | 'TEMPLATE_NAME_INVALID'
        | 'GENERATED_DOCUMENT_TITLE_INVALID';
      message: string;
    }
  | { code: 'TEMPLATE_FIELD_NOT_FOUND'; message: 'Такого поля немає в шаблоні' }
  | {
      code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE';
      message: 'Для цього типу поля відмінок не задається';
    }
  | {
      code: 'GENERATION_SOURCE_INVALID';
      message: 'Операцію-джерело не знайдено серед операцій документа';
    }
  | { code: 'PERSON_ATTRIBUTE_NOT_FOUND'; message: 'Реквізит не знайдено' }
  | { code: 'CATALOG_RECORD_NOT_FOUND'; message: string; recordType: 'DOCUMENT'; recordId: string };
