/**
 * SQL for the (inventory item, document) pairs that are linked: a document is linked to a card
 * exactly when the card's «Документи» tab lists it — the basis of any operation, draft or posted,
 * with a line of the card, or a manual attachment. One definition behind the inventory filter, the
 * document list filter and the document card count.
 */
export const inventoryDocumentLinkPairs = `
  SELECT operation_lines.inventory_item_id AS inventory_item_id, operations.document_id AS document_id
  FROM operation_lines
  JOIN operations ON operations.id = operation_lines.operation_id
  WHERE operations.document_id IS NOT NULL
  UNION
  SELECT inventory_item_id, document_id FROM inventory_document_links
`;
