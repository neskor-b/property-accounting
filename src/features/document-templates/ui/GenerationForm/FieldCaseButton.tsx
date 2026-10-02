import { TranslationOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Tooltip } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { GrammaticalCase, TemplateFieldKind } from '../../../../shared/schemas';
import { useTemplateFieldCaseMutation } from '../../api/document-template-api';
import { fieldKindHasCase, grammaticalCaseLabels, grammaticalCases, type TemplateFieldAddressDto } from '../../model/template-field-kinds';

type Props = {
  readonly templateId: string;
  readonly address: TemplateFieldAddressDto;
  readonly kind: TemplateFieldKind;
  readonly grammaticalCase: GrammaticalCase;
  // Called after the choice is stored: rewrites the text of the field (or of the whole column).
  readonly onApply: (grammaticalCase: GrammaticalCase) => Promise<void>;
};

// Stands above the input, next to the kind button. A person field stores the case with the
// template; a plain text field has none to store, so there the choice only rewrites the text.
export function FieldCaseButton({ templateId, address, kind, grammaticalCase, onApply }: Props) {
  const { notification } = AntdApp.useApp();
  const setCase = useTemplateFieldCaseMutation(templateId);
  const stored = fieldKindHasCase(kind);

  async function select(next: GrammaticalCase): Promise<void> {
    try {
      if (stored && next !== grammaticalCase) await setCase.mutateAsync({ ...address, grammaticalCase: next });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити відмінок поля'));
      return;
    }
    await onApply(next);
  }

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: grammaticalCases.map((value) => ({ key: value, label: grammaticalCaseLabels[value] })),
        selectable: stored,
        selectedKeys: stored ? [grammaticalCase] : [],
        onClick: ({ key }) => void select(key as GrammaticalCase),
      }}
    >
      <Tooltip title={stored ? `Відмінок: ${grammaticalCaseLabels[grammaticalCase]}` : 'Поставити у відмінок'}>
        <Button
          type={stored && grammaticalCase !== 'NOMINATIVE' ? 'link' : 'text'}
          size="small"
          loading={setCase.isPending}
          icon={<TranslationOutlined aria-hidden="true" />}
          aria-label={`Відмінок поля «${address.name}»`}
        />
      </Tooltip>
    </Dropdown>
  );
}
