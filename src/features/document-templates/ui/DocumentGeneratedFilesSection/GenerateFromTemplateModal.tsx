import { Alert, Flex, Modal, Spin, Typography } from 'antd';
import { useDocumentLabel } from '../../../documents';
import { useTemplateQuery } from '../../api/document-template-api';
import { GenerationForm } from '../GenerationForm';

type Props = {
  readonly documentId: string;
  readonly templateId: string;
  readonly onClose: () => void;
  readonly onGenerated: (result: { readonly id: string; readonly fileName: string }) => void;
};

export function GenerateFromTemplateModal({ documentId, templateId, onClose, onGenerated }: Props) {
  const template = useTemplateQuery(templateId);
  const basis = useDocumentLabel(documentId);
  const title = (
    <Flex vertical gap={2}>
      <span>{template.data?.template.name ?? 'Формування документа'}</span>
      <Typography.Text type="secondary" style={{ fontWeight: 'normal' }}>
        Документ-підстава: {basis.label ?? '…'}
      </Typography.Text>
    </Flex>
  );

  return (
    // At a 1024 px window the modal stays inside it: its content scrolls, the window never does.
    <Modal
      title={title}
      open
      onCancel={onClose}
      footer={null}
      width="min(1040px, calc(100vw - 32px))"
    >
      {template.isLoading ? <Spin tip="Завантаження шаблону…" /> : null}
      {template.isError ? (
        <Alert type="error" showIcon title="Не вдалося завантажити шаблон" />
      ) : null}
      {template.data ? (
        <GenerationForm
          template={template.data}
          start={{ kind: 'DOCUMENT', documentId }}
          onGenerated={onGenerated}
        />
      ) : null}
    </Modal>
  );
}
