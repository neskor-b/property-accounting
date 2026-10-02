import { zodResolver } from '@hookform/resolvers/zod';
import { inventoryDocumentLinkSchema } from '../../model/inventory-document-link-schema';
import { PaperClipOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Flex, Typography } from 'antd';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { InventoryDocumentDto } from '../../../../shared/contracts';
import { SearchSelect } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentOptionSource } from '../../../documents';
import { useInventoryAttachDocumentMutation } from '../../api/inventory-api';
import styles from './InventoryCardTabs.module.css';

export function InventoryDocumentAttachForm({ inventoryItemId, documents }: {
  readonly inventoryItemId: string;
  readonly documents: readonly InventoryDocumentDto[];
}) {
  const { notification } = AntdApp.useApp();
  const attach = useInventoryAttachDocumentMutation(inventoryItemId);
  const { control, handleSubmit, reset } = useForm({ resolver: zodResolver(inventoryDocumentLinkSchema), defaultValues: { documentId: '' } });
  const documentId = useWatch({ control, name: 'documentId' });
  const alreadyAttached = documents.some((document) => document.id === documentId && document.isManuallyLinked);
  const candidates = useDocumentOptionSource({
    selectedValue: documentId,
    toOption: (document) => ({
      value: document.id,
      label: `${document.documentTypeName} · ${document.number ?? 'Без номера'}${document.documentDate ? ` · ${document.documentDate}` : ''}`,
      disabled: documents.some((linked) => linked.id === document.id && linked.isManuallyLinked),
    }),
  });

  const submit = handleSubmit(async ({ documentId }) => {
    if (alreadyAttached) return;
    try {
      await attach.mutateAsync(documentId);
      reset();
      notification.success({ message: 'Документ прикріплено до майна' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося прикріпити документ'));
    }
  });

  return (
    <Flex gap="small" align="flex-start" wrap>
      <Controller control={control} name="documentId" render={({ field }) => (
        <SearchSelect
          id="inventory-document-attach"
          className={styles.documentSelect}
          label="Документ для прикріплення"
          placeholder="Оберіть існуючий документ"
          source={candidates}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={attach.isPending}
          emptyNotice={<Typography.Text type="secondary">Документів ще немає</Typography.Text>}
          popupAction={null}
        />
      )} />
      <Button type="primary" icon={<PaperClipOutlined />} disabled={!documentId || alreadyAttached} loading={attach.isPending} onClick={() => void submit()}>
        Прикріпити
      </Button>
    </Flex>
  );
}
