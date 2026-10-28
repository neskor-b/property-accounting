import { useState } from 'react';
import { Flex, Tag, Tooltip, Typography } from 'antd';
import type { OperationTypeBasisDocumentDto } from '../../../../shared/operation-types/contract';

const visibleCount = 3;

type BasisDocumentsCellProps = {
  /** The type's list, already in basis order. */
  readonly basisDocuments: readonly OperationTypeBasisDocumentDto[];
};

function ruleText(rule: OperationTypeBasisDocumentDto): string {
  return rule.required ? `${rule.documentTypeName} · обовʼязк.` : rule.documentTypeName;
}

/**
 * The «Документи-підстави» cell of the operation types table: a tag per type, a required one in bold
 * with «обовʼязк.» so the flag does not rest on colour alone; past three, «+N» with a tooltip naming
 * the whole list; an empty list reads «Без підстав».
 */
export function BasisDocumentsCell({ basisDocuments }: BasisDocumentsCellProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  if (basisDocuments.length === 0) {
    return <Typography.Text type="secondary">Без підстав</Typography.Text>;
  }
  const hidden = basisDocuments.length - visibleCount;
  return (
    <Flex wrap gap={4}>
      {basisDocuments.slice(0, visibleCount).map((rule) => (
        <Tag key={rule.documentTypeId} style={{ whiteSpace: 'normal' }}>
          {rule.required ? (
            <>
              <Typography.Text strong>{rule.documentTypeName}</Typography.Text> · обовʼязк.
            </>
          ) : (
            rule.documentTypeName
          )}
        </Tag>
      ))}
      {hidden > 0 ? (
        <Tooltip
          title={basisDocuments.map(ruleText).join(', ')}
          trigger={['hover', 'focus']}
          open={tooltipOpen}
          onOpenChange={setTooltipOpen}
        >
          <Tag
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setTooltipOpen(false);
              }
            }}
          >
            +{hidden}
          </Tag>
        </Tooltip>
      ) : null}
    </Flex>
  );
}
