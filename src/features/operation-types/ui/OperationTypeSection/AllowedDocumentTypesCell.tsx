import { Button, Flex, Tag, Typography } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import type { ReactElement } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';

/**
 * Table cell listing the document types an operation type accepts as a basis,
 * with an edit button for active types. Resolves type names itself; editing is
 * delegated to `onEdit`.
 */
export function AllowedDocumentTypesCell({
  operationType,
  onEdit,
}: {
  readonly operationType: OperationTypeDto;
  readonly onEdit: () => void;
}): ReactElement {
  return (
    <Flex vertical align="center" gap={4} style={{ width: '100%', maxWidth: 280 }}>
      {operationType.basisDocuments.length === 0 ? (
        <Typography.Text type="secondary">Не налаштовано</Typography.Text>
      ) : (
        <Flex wrap gap={4} justify="center">
          {operationType.basisDocuments.map((rule) => (
            <Tag
              key={rule.documentTypeId}
              color={rule.documentTypeIsActive ? undefined : 'warning'}
              aria-label={
                rule.documentTypeIsActive
                  ? rule.documentTypeName
                  : `${rule.documentTypeName}, неактивний тип документа`
              }
            >
              {rule.documentTypeName}
              {rule.documentTypeIsActive ? null : ' · неактивний'}
            </Tag>
          ))}
        </Flex>
      )}
      {operationType.isActive ? (
        <Button
          type="link"
          icon={<EditOutlined />}
          aria-label={`Змінити допустимі підстави для ${operationType.name}`}
          onClick={onEdit}
          size="small"
        >
          Змінити
        </Button>
      ) : null}
    </Flex>
  );
}
