import type { DocumentAttentionFilter } from '../../../shared/documents/contract';

const predicates: Record<DocumentAttentionFilter, string> = {
  UNSIGNED: 'documents.is_signed = 0',
  SIGNED_WITHOUT_POSTING: `documents.is_signed = 1
    AND document_types.causes_movement = 1
    AND NOT EXISTS (SELECT 1 FROM operation_basis_documents
      JOIN operations ON operations.id = operation_basis_documents.operation_id
      WHERE operation_basis_documents.document_id = documents.id
        AND operations.state = 'POSTED')`,
  UNFINISHED: `EXISTS (SELECT 1 FROM document_type_statuses current_status
    WHERE current_status.document_type_id = documents.document_type_id
      AND current_status.status_id = documents.status_id AND current_status.is_final = 0)`,
};

/** Closed reminder categories shared by document selection and home counts; never accepts SQL. */
export function documentAttentionPredicate(attention: DocumentAttentionFilter): string {
  return predicates[attention];
}
