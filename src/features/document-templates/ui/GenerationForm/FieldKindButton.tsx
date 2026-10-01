import { SettingOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { TemplateFieldKind } from '../../../../shared/schemas';
import { useTemplateFieldKindMutation } from '../../api/document-template-api';
import { fieldKindGroups, fieldKindLabels, type TemplateFieldAddressDto } from '../../model/template-field-kinds';

type Props = {
  readonly templateId: string;
  readonly address: TemplateFieldAddressDto;
  readonly kind: TemplateFieldKind;
};

const items: MenuProps['items'] = fieldKindGroups.flatMap((group, index) => [
  ...(index > 0 ? [{ type: 'divider' as const, key: `divider-${index}` }] : []),
  ...group.map((kind) => ({ key: kind, label: fieldKindLabels[kind] })),
]);

export function FieldKindButton({ templateId, address, kind }: Props) {
  const { notification } = AntdApp.useApp();
  const setKind = useTemplateFieldKindMutation(templateId);

  async function select(next: TemplateFieldKind): Promise<void> {
    if (next === kind) return;
    try {
      await setKind.mutateAsync({ ...address, kind: next });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити тип поля'));
    }
  }

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items,
        selectable: true,
        selectedKeys: [kind],
        onClick: ({ key }) => void select(key as TemplateFieldKind),
      }}
    >
      <Tooltip title={`Тип поля: ${fieldKindLabels[kind]}`}>
        <Button
          type="text"
          size="small"
          loading={setKind.isPending}
          icon={<SettingOutlined aria-hidden="true" />}
          aria-label={`Тип поля «${address.name}»`}
        />
      </Tooltip>
    </Dropdown>
  );
}
