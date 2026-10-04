import { zodResolver } from '@hookform/resolvers/zod';
import { PaperClipOutlined, PlusOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Flex, Typography } from 'antd';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { DocumentDto } from '../../../../shared/contracts';
import { SearchSelect } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { DocumentCreateModal, useDocumentOptionSource } from '../../../documents';
import { useInventoryAttachDocumentMutation } from '../../api/inventory-api';
import { inventoryDocumentLinkSchema } from '../../model/inventory-document-link-schema';
import styles from './DocumentAttachPanel.module.css';

type DocumentAttachPanelProps = {
  readonly inventoryItemIds: readonly string[];
  // Documents already attached by hand to every one of these cards; they cannot be chosen again.
  readonly attachedDocumentIds?: readonly string[];
  // Pre-fills the date of a document created here; the user can still change it.
  readonly initialDocumentDate?: string;
  readonly onAttached?: () => void;
  readonly onBusyChange?: (busy: boolean) => void;
};

/**
 * Attaches an existing document, or creates one and attaches it. Creation and attachment are two
 * transactions (design §3.7): when the attachment fails the document already exists, so the
 * failure says so and retries the attachment alone.
 */
export function DocumentAttachPanel({
  inventoryItemIds,
  attachedDocumentIds = [],
  initialDocumentDate,
  onAttached,
  onBusyChange,
}: DocumentAttachPanelProps) {
  const { notification } = AntdApp.useApp();
  const attach = useInventoryAttachDocumentMutation(inventoryItemIds);
  const [isCreating, setIsCreating] = useState(false);
  const { control, handleSubmit, reset } = useForm({
    resolver: zodResolver(inventoryDocumentLinkSchema),
    defaultValues: { documentId: '' },
  });
  const documentId = useWatch({ control, name: 'documentId' });
  const alreadyAttached = attachedDocumentIds.includes(documentId);
  const candidates = useDocumentOptionSource({
    selectedValue: documentId,
    toOption: (document) => ({
      value: document.id,
      label: `${document.documentTypeName} · ${document.number ?? 'Без номера'}${document.documentDate ? ` · ${document.documentDate}` : ''}`,
      disabled: attachedDocumentIds.includes(document.id),
    }),
  });

  const attachChosen = handleSubmit(async ({ documentId }) => {
    if (alreadyAttached) return;
    onBusyChange?.(true);
    try {
      await attach.mutateAsync(documentId);
      reset();
      notification.success({ message: 'Документ прикріплено до майна' });
      onAttached?.();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося прикріпити документ'));
    } finally {
      onBusyChange?.(false);
    }
  });

  async function attachCreated(document: DocumentDto): Promise<void> {
    const key = `inventory-attach-created-document-${document.id}`;
    onBusyChange?.(true);
    try {
      await attach.mutateAsync(document.id);
      notification.success({ key, message: 'Документ створено і прикріплено до майна' });
      onAttached?.();
    } catch (error) {
      notification.error({
        ...failureNotification(error, 'Документ створено, але не прикріплено'),
        key,
        duration: 0,
        actions: (
          <Button
            size="small"
            type="primary"
            onClick={() => {
              notification.destroy(key);
              void attachCreated(document);
            }}
          >
            Повторити прикріплення
          </Button>
        ),
      });
    } finally {
      onBusyChange?.(false);
    }
  }

  function chooseCreated(document: DocumentDto): void {
    setIsCreating(false);
    void attachCreated(document);
  }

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
      <Button
        type="primary"
        icon={<PaperClipOutlined aria-hidden="true" />}
        disabled={!documentId || alreadyAttached}
        loading={attach.isPending}
        onClick={() => void attachChosen()}
      >
        Прикріпити
      </Button>
      <Button
        icon={<PlusOutlined aria-hidden="true" />}
        disabled={attach.isPending}
        onClick={() => { setIsCreating(true); onBusyChange?.(true); }}
      >
        Створити документ
      </Button>
      <DocumentCreateModal
        open={isCreating}
        onClose={() => { setIsCreating(false); onBusyChange?.(false); }}
        onCreated={chooseCreated}
        initialDocumentDate={initialDocumentDate}
      />
    </Flex>
  );
}
