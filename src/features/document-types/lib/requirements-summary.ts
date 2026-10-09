import type { DocumentTypeDto } from '../../../shared/document-types/contract';

// A table row shows the requirements as a list, not as four flag columns: the columns would take
// the width the table gives to the type name.
export function requirementsSummary(documentType: DocumentTypeDto): string {
  const required = [
    documentType.requiresNumber ? 'номер' : null,
    documentType.requiresDocumentDate ? 'дата' : null,
    documentType.requiresRegister ? 'журнал' : null,
    documentType.requiresRegisterEntryNumber ? 'номер запису' : null,
  ].filter((label): label is string => label !== null);

  return required.length === 0 ? 'Немає' : required.join(', ');
}
