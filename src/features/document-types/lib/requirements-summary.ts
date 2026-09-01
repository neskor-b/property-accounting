import type { DocumentTypeDto } from '../../../shared/contracts';

// Рядок таблиці показує реквізити переліком, а не чотирма колонками прапорців: колонки зайняли б
// ширину, яку таблиця віддає назві типу.
export function requirementsSummary(documentType: DocumentTypeDto): string {
  const required = [
    documentType.requiresNumber ? 'номер' : null,
    documentType.requiresDocumentDate ? 'дата' : null,
    documentType.requiresRegister ? 'журнал' : null,
    documentType.requiresRegisterEntryNumber ? 'номер запису' : null,
  ].filter((label): label is string => label !== null);

  return required.length === 0 ? 'Немає' : required.join(', ');
}
