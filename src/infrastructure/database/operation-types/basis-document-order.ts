/**
 * The basis order of an operation's documents and of a type's basis list: required first, then by
 * document type name, then by id (spec «Порядок підстав»).
 */

/**
 * ORDER BY terms of the basis order. The query aliases the list row `requirement` (LEFT JOIN for an
 * operation's documents, so a type outside the list has NULLs) and the type `document_types`.
 */
export const basisDocumentOrderBy =
  'requirement.document_type_id IS NULL, requirement.is_required DESC, document_types.name, document_types.id';
