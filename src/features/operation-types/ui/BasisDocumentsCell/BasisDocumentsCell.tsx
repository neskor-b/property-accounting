import { useState } from 'react';
import { Flex, Tag, Tooltip, Typography } from 'antd';
import type {
  OperationTypeBasisDocumentDto,
  OperationTypeBasisDocumentGroupDto,
} from '../../../../shared/operation-types/contract';

const visibleCount = 3;

type BasisDocumentsCellProps = {
  /** The type's list, already in basis order. */
  readonly groups: readonly OperationTypeBasisDocumentGroupDto[];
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
export function BasisDocumentsCell({ basisDocuments, groups }: BasisDocumentsCellProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  if (basisDocuments.length === 0 && groups.length === 0) {
    return <Typography.Text type="secondary">Без підстав</Typography.Text>;
  }
  const hidden = basisDocuments.length - visibleCount;
  return (
    <Flex wrap gap={4}>
      {groups.map((group) => (
        <Tooltip
          key={group.id}
          title={group.documentTypes.map((type) => type.documentTypeName).join(', ')}
        >
          <Tag style={{ whiteSpace: 'normal' }}>{group.name} · Один із переліку · рівно один</Tag>
        </Tooltip>
      ))}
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
