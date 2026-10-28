import { Flex, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { OperationBasisDocumentDto } from '../../../../shared/operations/contract';
import { formatDate } from '../../../../renderer/lib/format-date';

type OperationBasisDocumentsListProps = {
  /** The operation's basis documents, already in basis order. */
  readonly documents: readonly OperationBasisDocumentDto[];
};

/**
 * The «Документи-підстави» block of the operation card: one row per document with type, number,
 * date and status, each a link to the document card; «Без документа» when there are none.
 */
export function OperationBasisDocumentsList({ documents }: OperationBasisDocumentsListProps) {
  if (documents.length === 0) {
    return <Typography.Text type="secondary">Без документа</Typography.Text>;
  }
  return (
    <Flex vertical gap={4}>
      {documents.map((document) => (
        <Link
          key={document.documentId}
          to="/documents/$documentId"
          params={{ documentId: document.documentId }}
        >
          {document.documentTypeName} · {document.number ?? 'Без номера'} ·{' '}
          {document.documentDate ? formatDate(document.documentDate) : 'Не зазначено'} ·{' '}
          {document.statusName}
        </Link>
      ))}
    </Flex>
  );
}
