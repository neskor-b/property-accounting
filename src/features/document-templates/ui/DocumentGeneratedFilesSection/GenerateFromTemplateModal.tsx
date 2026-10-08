import { Alert, Modal, Spin } from 'antd';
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

  return (
    <Modal title="Формування документа" open onCancel={onClose} footer={null} width={1040}>
      {template.isLoading ? <Spin tip="Завантаження шаблону…" /> : null}
      {template.isError ? (
        <Alert type="error" showIcon title="Не вдалося завантажити шаблон" />
      ) : null}
      {template.data ? (
        <GenerationForm
          form={template.data.form}
          fieldKinds={template.data.fieldKinds}
          fieldCases={template.data.fieldCases}
          roles={template.data.roles}
          fieldRoles={template.data.fieldRoles}
          templateId={templateId}
          templateName={template.data.template.name}
          documentId={documentId}
          onGenerated={onGenerated}
        />
      ) : null}
    </Modal>
  );
}
