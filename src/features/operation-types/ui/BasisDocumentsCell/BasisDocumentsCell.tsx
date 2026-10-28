import { useState } from 'react';
import { compareBasisDocuments } from '../../../../shared/operation-types/basis-document-order';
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

/**
 * The «Документи-підстави» cell of the operation types table: a tag per type, a required one in bold
 * with «обовʼязк.» so the flag does not rest on colour alone; past three, «+N» with a tooltip naming
 * the remaining requirements; an empty list reads «Без підстав».
 */
export function BasisDocumentsCell({ basisDocuments, groups }: BasisDocumentsCellProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  if (basisDocuments.length === 0 && groups.length === 0) {
    return <Typography.Text type="secondary">Без підстав</Typography.Text>;
  }
  const requirements = [
    ...basisDocuments.map((rule) => ({
      ...rule,
      key: `single-${rule.documentTypeId}`,
      summary: rule.required ? `${rule.documentTypeName} · обовʼязк.` : rule.documentTypeName,
      detail: null,
    })),
    ...groups.map((group) => ({
      documentTypeId: group.id,
      documentTypeName: group.name,
      required: true,
      key: `group-${group.id}`,
      summary: `${group.name} · один із ${group.documentTypes.length}`,
      detail: group.documentTypes.map((type) => type.documentTypeName).join(', '),
    })),
  ].sort(compareBasisDocuments);
  const hidden = requirements.length - visibleCount;
  return (
    <Flex wrap gap={4}>
      {requirements.slice(0, visibleCount).map((requirement) => (
        <Tooltip key={requirement.key} title={requirement.detail} trigger={['hover', 'focus']}>
          <Tag
            tabIndex={requirement.detail === null ? undefined : 0}
            style={{ whiteSpace: 'normal' }}
          >
            {requirement.required ? (
              <Typography.Text strong>{requirement.summary}</Typography.Text>
            ) : (
              requirement.summary
            )}
          </Tag>
        </Tooltip>
      ))}
      {hidden > 0 ? (
        <Tooltip
          title={requirements
            .slice(visibleCount)
            .map((requirement) =>
              requirement.detail
                ? `${requirement.summary}: ${requirement.detail}`
                : requirement.summary,
            )
            .join('; ')}
          trigger={['hover', 'focus']}
          open={tooltipOpen}
          onOpenChange={setTooltipOpen}
        >
          <Tag
            tabIndex={0}
            aria-label={`Ще ${hidden} підстав`}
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
