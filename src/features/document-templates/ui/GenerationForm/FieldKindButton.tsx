import {
  BookOutlined, CalendarOutlined, DatabaseOutlined, EnvironmentOutlined, FontSizeOutlined, ProfileOutlined, UserOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import { App as AntdApp, Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { GrammaticalCase, TemplateFieldKind } from '../../../../shared/schemas';
import { useTemplateFieldCaseMutation, useTemplateFieldKindMutation } from '../../api/document-template-api';
import {
  fieldKindGroups, fieldKindHasCase, fieldKindLabels, grammaticalCaseLabels, grammaticalCases, type TemplateFieldAddressDto,
} from '../../model/template-field-kinds';

type Props = {
  readonly templateId: string;
  readonly address: TemplateFieldAddressDto;
  readonly kind: TemplateFieldKind;
  readonly grammaticalCase: GrammaticalCase;
};

const casePrefix = 'case:';

// The icon is the indicator of the current kind: a plain-text field keeps a muted button, any other kind is accented.
const kindIcons: Record<TemplateFieldKind, ReactNode> = {
  TEXT: <FontSizeOutlined aria-hidden="true" />,
  DATE: <CalendarOutlined aria-hidden="true" />,
  RESPONSIBLE_PERSON: <UserOutlined aria-hidden="true" />,
  LOCATION: <EnvironmentOutlined aria-hidden="true" />,
  ACCOUNTING_BOOK: <BookOutlined aria-hidden="true" />,
  DOCUMENT_REGISTER: <ProfileOutlined aria-hidden="true" />,
  INVENTORY_NAME: <DatabaseOutlined aria-hidden="true" />,
  INVENTORY_NUMBER: <DatabaseOutlined aria-hidden="true" />,
  INVENTORY_UNIT: <DatabaseOutlined aria-hidden="true" />,
  INVENTORY_PRICE: <DatabaseOutlined aria-hidden="true" />,
  PERSON_ATTRIBUTE: <UserOutlined aria-hidden="true" />,
};

const kindItems: NonNullable<MenuProps['items']> = fieldKindGroups.flatMap((group, index) => [
  ...(index > 0 ? [{ type: 'divider' as const, key: `divider-${index}` }] : []),
  ...group.map((kind) => ({ key: kind, icon: kindIcons[kind], label: fieldKindLabels[kind] })),
]);

const caseItems: NonNullable<MenuProps['items']> = [
  { type: 'divider', key: 'divider-case' },
  {
    type: 'group',
    key: 'case-group',
    label: 'Відмінок',
    children: grammaticalCases.map((grammaticalCase) => ({ key: `${casePrefix}${grammaticalCase}`, label: grammaticalCaseLabels[grammaticalCase] })),
  },
];

export function FieldKindButton({ templateId, address, kind, grammaticalCase }: Props) {
  const { notification } = AntdApp.useApp();
  const setKind = useTemplateFieldKindMutation(templateId);
  const setCase = useTemplateFieldCaseMutation(templateId);
  const hasCase = fieldKindHasCase(kind);

  async function select(next: TemplateFieldKind): Promise<void> {
    if (next === kind) return;
    try {
      await setKind.mutateAsync({ ...address, kind: next, attributeId: null });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити тип поля'));
    }
  }

  async function selectCase(next: GrammaticalCase): Promise<void> {
    if (next === grammaticalCase) return;
    try {
      await setCase.mutateAsync({ ...address, grammaticalCase: next });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити відмінок поля'));
    }
  }

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: hasCase ? [...kindItems, ...caseItems] : kindItems,
        selectable: true,
        selectedKeys: hasCase ? [kind, `${casePrefix}${grammaticalCase}`] : [kind],
        onClick: ({ key }) => {
          if (key.startsWith(casePrefix)) void selectCase(key.slice(casePrefix.length) as GrammaticalCase);
          else void select(key as TemplateFieldKind);
        },
      }}
    >
      <Tooltip title={`Тип поля: ${fieldKindLabels[kind]}${hasCase ? `, ${grammaticalCaseLabels[grammaticalCase]}` : ''}`}>
        <Button
          type={kind === 'TEXT' ? 'text' : 'link'}
          size="small"
          loading={setKind.isPending || setCase.isPending}
          icon={kindIcons[kind]}
          aria-label={`Тип поля «${address.name}»: ${fieldKindLabels[kind]}`}
        />
      </Tooltip>
    </Dropdown>
  );
}
