import {
  BookOutlined, CalendarOutlined, DatabaseOutlined, EnvironmentOutlined, FontSizeOutlined, ProfileOutlined, UserOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import { App as AntdApp, Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { usePersonAttributesQuery } from '../../../responsible-people';
import type { GrammaticalCase, TemplateFieldKind } from '../../../../shared/schemas';
import { useTemplateFieldCaseMutation, useTemplateFieldKindMutation } from '../../api/document-template-api';
import {
  fieldKindGroups, fieldKindHasCase, fieldKindLabels, grammaticalCaseLabels, grammaticalCases, type TemplateFieldAddressDto,
} from '../../model/template-field-kinds';

type Props = {
  readonly templateId: string;
  readonly address: TemplateFieldAddressDto;
  readonly kind: TemplateFieldKind;
  // The attribute a `PERSON_ATTRIBUTE` field is bound to.
  readonly attributeId: string | null;
  readonly grammaticalCase: GrammaticalCase;
};

const casePrefix = 'case:';
const attributePrefix = 'attribute:';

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

const kindMenuItem = (kind: TemplateFieldKind) => ({ key: kind, icon: kindIcons[kind], label: fieldKindLabels[kind] });

function kindMenuItems(personGroup: NonNullable<MenuProps['items']>): NonNullable<MenuProps['items']> {
  const groups = fieldKindGroups.map((group) => group.map(kindMenuItem));
  const withPerson = [groups[0], personGroup, ...groups.slice(1)];
  return withPerson.flatMap((group, index) => [
    ...(index > 0 ? [{ type: 'divider' as const, key: `divider-${index}` }] : []),
    ...group,
  ]);
}

const caseItems: NonNullable<MenuProps['items']> = [
  { type: 'divider', key: 'divider-case' },
  {
    type: 'group',
    key: 'case-group',
    label: 'Відмінок',
    children: grammaticalCases.map((grammaticalCase) => ({ key: `${casePrefix}${grammaticalCase}`, label: grammaticalCaseLabels[grammaticalCase] })),
  },
];

export function FieldKindButton({ templateId, address, kind, attributeId, grammaticalCase }: Props) {
  const { notification } = AntdApp.useApp();
  const setKind = useTemplateFieldKindMutation(templateId);
  const setCase = useTemplateFieldCaseMutation(templateId);
  const attributes = usePersonAttributesQuery().data ?? [];
  const hasCase = fieldKindHasCase(kind);
  const selectedKey = kind === 'PERSON_ATTRIBUTE' ? `${attributePrefix}${attributeId}` : kind;
  const boundAttribute = attributeId === null ? undefined : attributes.find((attribute) => attribute.id === attributeId);
  const kindLabel = kind !== 'PERSON_ATTRIBUTE'
    ? fieldKindLabels[kind]
    : `Особа: ${boundAttribute?.name ?? 'реквізит'}${boundAttribute?.isActive === false ? ' (неактивний)' : ''}`;
  // A deactivated attribute is no longer offered, but a field already bound to it keeps its entry visible.
  const attributeItems = attributes
    .filter((attribute) => attribute.isActive || attribute.id === attributeId)
    .map((attribute) => ({
      key: `${attributePrefix}${attribute.id}`,
      icon: kindIcons.PERSON_ATTRIBUTE,
      label: `Особа: ${attribute.name}${attribute.isActive ? '' : ' (неактивний)'}`,
    }));
  const items = kindMenuItems([kindMenuItem('RESPONSIBLE_PERSON'), ...attributeItems]);

  async function select(key: string): Promise<void> {
    if (key === selectedKey) return;
    const next = key.startsWith(attributePrefix)
      ? { kind: 'PERSON_ATTRIBUTE' as const, attributeId: key.slice(attributePrefix.length) }
      : { kind: key as TemplateFieldKind, attributeId: null };
    try {
      await setKind.mutateAsync({ ...address, ...next });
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
        items: hasCase ? [...items, ...caseItems] : items,
        selectable: true,
        selectedKeys: hasCase ? [selectedKey, `${casePrefix}${grammaticalCase}`] : [selectedKey],
        onClick: ({ key }) => {
          if (key.startsWith(casePrefix)) void selectCase(key.slice(casePrefix.length) as GrammaticalCase);
          else void select(key);
        },
      }}
    >
      <Tooltip title={`Тип поля: ${kindLabel}${hasCase ? `, ${grammaticalCaseLabels[grammaticalCase]}` : ''}`}>
        <Button
          type={kind === 'TEXT' ? 'text' : 'link'}
          size="small"
          loading={setKind.isPending || setCase.isPending}
          icon={kindIcons[kind]}
          aria-label={`Тип поля «${address.name}»: ${kindLabel}`}
        />
      </Tooltip>
    </Dropdown>
  );
}
