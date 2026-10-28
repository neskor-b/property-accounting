import { Space, Tag, Tooltip, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { OperationBasisDocumentDto } from '../../../../shared/operations/contract';
import { formatDocumentLabel } from '../../lib/format-document-label';

type BasisDocumentsSummaryProps = {
  /** An operation's basis documents, already in basis order. */
  readonly documents: readonly OperationBasisDocumentDto[];
};

/**
 * The narrow-column view of an operation's basis documents: a link to the first one, «+N» with a
 * tooltip naming all of them on hover or focus when there are more, «Без документа» when there
 * are none. Clicks and overflow-tag key events do not reach a row that opens the operation card.
 */
export function BasisDocumentsSummary({ documents }: BasisDocumentsSummaryProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [first] = documents;
  if (first === undefined) {
    return <Typography.Text type="secondary">Без документа</Typography.Text>;
  }
  const hidden = documents.length - 1;
  return (
    <Space size={4} wrap>
      <Link
        to="/documents/$documentId"
        params={{ documentId: first.documentId }}
        onClick={(event) => event.stopPropagation()}
      >
        {first.documentTypeName} · {first.number ?? 'Без номера'}
      </Link>
      {hidden > 0 ? (
        <Tooltip
          title={documents.map(formatDocumentLabel).join(', ')}
          trigger={['hover', 'focus']}
          open={tooltipOpen}
          onOpenChange={setTooltipOpen}
        >
          <Tag
            tabIndex={0}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === ' ') event.preventDefault();
              if (event.key === 'Escape') setTooltipOpen(false);
            }}
          >
            +{hidden}
          </Tag>
        </Tooltip>
      ) : null}
    </Space>
  );
}
