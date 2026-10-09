import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Modal, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import type { GeneratedDocumentSummaryDto } from '../../../../shared/document-templates/contract';
import { SearchSelect } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentOptionSource } from '../../../documents';
import { useGeneratedDocumentLinkMutation } from '../../api/document-template-api';

const linkSchema = z.object({
  documentId: z.string().trim().min(1, 'Оберіть документ'),
});

export function LinkDocumentDialog({
  generated,
  onClose,
}: {
  readonly generated: GeneratedDocumentSummaryDto;
  readonly onClose: () => void;
}) {
  const inputId = useId();
  const { notification } = AntdApp.useApp();
  const link = useGeneratedDocumentLinkMutation();
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof linkSchema>,
    unknown,
    z.output<typeof linkSchema>
  >({
    resolver: zodResolver(linkSchema),
    defaultValues: { documentId: '' },
  });
  const selectedDocumentId = useWatch({ control, name: 'documentId' });
  const documents = useDocumentOptionSource({
    selectedValue: selectedDocumentId,
    toOption: (document) => ({
      value: document.id,
      label: `${document.documentTypeName} ${document.number ?? 'без номера'}`,
    }),
  });

  async function submit(values: z.output<typeof linkSchema>): Promise<void> {
    try {
      await link.mutateAsync({ id: generated.id, documentId: values.documentId });
      onClose();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося прив’язати файл до документа'));
    }
  }

  return (
    <Modal
      open
      title="Прив’язати до документа"
      okText="Прив’язати"
      okButtonProps={{ disabled: !selectedDocumentId }}
      confirmLoading={link.isPending}
      cancelText="Скасувати"
      onOk={() => void handleSubmit(submit)()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={handleSubmit(submit)}>
        <Form.Item
          label="Документ"
          htmlFor={inputId}
          validateStatus={formState.errors.documentId ? 'error' : undefined}
          help={formState.errors.documentId?.message}
        >
          <Controller
            name="documentId"
            control={control}
            render={({ field }) => (
              <SearchSelect
                id={inputId}
                label="Документ"
                placeholder="Оберіть документ"
                source={documents}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={link.isPending}
                emptyNotice={
                  <Typography.Text type="secondary">Документів ще немає</Typography.Text>
                }
                popupAction={null}
              />
            )}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
