import { Button, Flex, Tag, Typography } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import type { ReactElement } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useDocumentTypes } from '../../../document-types';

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
  const documentTypes = useDocumentTypes(true);

  const documentTypeById = (id: string): { name: string; isActive: boolean } => {
    const documentType = documentTypes.data?.find((type) => type.id === id);
    return {
      name: documentType?.name ?? 'Невідомий тип',
      isActive: documentType?.isActive ?? true,
    };
  };

  return (
    <Flex vertical align="center" gap={4} style={{ width: '100%', maxWidth: 280 }}>
      {operationType.allowedDocumentTypeIds.length === 0 ? (
        <Typography.Text type="secondary">Не налаштовано</Typography.Text>
      ) : (
        <Flex wrap gap={4} justify="center">
          {operationType.allowedDocumentTypeIds.map((documentTypeId) => {
            const documentType = documentTypeById(documentTypeId);
            return (
              <Tag
                key={documentTypeId}
                color={documentType.isActive ? undefined : 'warning'}
                aria-label={
                  documentType.isActive
                    ? documentType.name
                    : `${documentType.name}, неактивний тип документа`
                }
              >
                {documentType.name}
                {documentType.isActive ? null : ' · неактивний'}
              </Tag>
            );
          })}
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
