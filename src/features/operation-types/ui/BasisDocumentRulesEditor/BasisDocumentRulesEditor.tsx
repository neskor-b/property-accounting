import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { App, Button, Flex, Segmented, Select, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  BasisDocumentGroupRule,
  BasisDocumentRule,
} from '../../../../shared/operation-types/contract';
import { maxBasisDocumentTypes } from '../../../../shared/operation-types/basis-document-policy';
import { compareBasisDocuments } from '../../../../shared/operation-types/basis-document-order';
import { useNarrowContainer } from '../../../../renderer/lib/hooks';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { DocumentTypeQuickCreate, useDocumentTypes } from '../../../document-types';
import { compareBasisRules } from '../../lib/basis-document-order';
import { BasisRequirementDialog } from './BasisRequirementDialog';

type BasisRow =
  | {
      readonly kind: 'single';
      readonly key: string;
      readonly rule: BasisDocumentRule;
      readonly documentTypeId: string;
      readonly documentTypeName: string;
      readonly required: boolean;
    }
  | {
      readonly kind: 'group';
      readonly key: string;
      readonly group: BasisDocumentGroupRule;
      readonly documentTypeId: string;
      readonly documentTypeName: string;
      readonly required: true;
    };

const inactiveSuffix = ' · Неактивний';

/** Below this container width the kind and the required flag move under the requirement's name. */
const compactWidth = 640;

/**
 * The basis requirements of one operation type as a table in basis order, edited in place: a
 * single type's requirement toggles in its row, a type is added with one choice, and a «один із
 * переліку» requirement opens its own dialog. Every change goes to the parent React Hook Form
 * through `onChange` / `onGroupsChange`; nothing is saved here. Renders no surface of its own.
 */
export function BasisDocumentRulesEditor({
  value,
  onChange,
  groups,
  onGroupsChange,
  disabled = false,
}: {
  readonly value: readonly BasisDocumentRule[];
  readonly onChange: (next: readonly BasisDocumentRule[]) => void;
  readonly groups: readonly BasisDocumentGroupRule[];
  readonly onGroupsChange: (groups: readonly BasisDocumentGroupRule[]) => void;
  readonly disabled?: boolean;
}) {
  const { notification } = App.useApp();
  const [containerRef, isCompact] = useNarrowContainer<HTMLElement>(compactWidth);
  const dialog = useModalTarget<BasisDocumentGroupRule>();
  const documentTypes = useDocumentTypes(true).data ?? [];
  const typeOf = (id: string) => documentTypes.find((type) => type.id === id);
  const nameOf = (id: string) => typeOf(id)?.name ?? 'Тип документа';
  const isInactive = (id: string) => typeOf(id)?.isActive === false;
  const used = new Set([
    ...value.map((rule) => rule.documentTypeId),
    ...groups.flatMap((group) => group.documentTypeIds),
  ]);
  const isFull = used.size >= maxBasisDocumentTypes;
  const addable = documentTypes.filter(
    (type) => type.isActive && type.causesMovement && !used.has(type.id),
  );
  const target = dialog.target;
  const editingIds = target?.documentTypeIds ?? [];
  const groupCandidates = documentTypes.filter(
    (type) =>
      editingIds.includes(type.id) || (type.isActive && type.causesMovement && !used.has(type.id)),
  );
  const groupCapacity =
    maxBasisDocumentTypes - used.size + editingIds.filter((id) => used.has(id)).length;

  const rows: BasisRow[] = [
    ...value.map((rule) => ({
      kind: 'single' as const,
      key: `single-${rule.documentTypeId}`,
      rule,
      documentTypeId: rule.documentTypeId,
      documentTypeName: nameOf(rule.documentTypeId),
      required: rule.required,
    })),
    ...groups.map((group) => ({
      kind: 'group' as const,
      key: `group-${group.id}`,
      group,
      documentTypeId: group.id,
      documentTypeName: group.name,
      required: true as const,
    })),
  ].sort(compareBasisDocuments);

  function addSingle(documentTypeId: string): void {
    onChange(
      [...value, { documentTypeId, required: false }].sort((left, right) =>
        compareBasisRules(left, right, nameOf),
      ),
    );
  }
  function setRequired(documentTypeId: string, required: boolean): void {
    onChange(
      value.map((rule) => (rule.documentTypeId === documentTypeId ? { ...rule, required } : rule)),
    );
  }
  function remove(row: BasisRow): void {
    if (row.kind === 'single') {
      onChange(value.filter((rule) => rule.documentTypeId !== row.rule.documentTypeId));
    } else {
      onGroupsChange(groups.filter((group) => group.id !== row.group.id));
    }
  }
  function saveGroup(next: BasisDocumentGroupRule): void {
    onGroupsChange([...groups.filter((group) => group.id !== next.id), next]);
    dialog.close();
  }

  function requirementCell(row: BasisRow) {
    return row.kind === 'single' ? (
      <Flex gap={8} align="center" wrap>
        <Typography.Text strong>{row.documentTypeName}</Typography.Text>
        {isInactive(row.documentTypeId) ? <Tag>Неактивний</Tag> : null}
      </Flex>
    ) : (
      <Flex vertical gap={6}>
        <Typography.Text strong>{row.documentTypeName}</Typography.Text>
        <Flex wrap gap={4}>
          {row.group.documentTypeIds.map((id) => (
            <Tag key={id}>
              {nameOf(id)}
              {isInactive(id) ? inactiveSuffix : ''}
            </Tag>
          ))}
        </Flex>
        <Typography.Text type="secondary">
          Обирають один документ будь-якого з цих типів
        </Typography.Text>
      </Flex>
    );
  }
  function kindCell(row: BasisRow) {
    return row.kind === 'single' ? (
      <Tag>Конкретний тип</Tag>
    ) : (
      <Tag color="processing">Один із переліку</Tag>
    );
  }
  function requiredCell(row: BasisRow) {
    return row.kind === 'group' ? (
      <Typography.Text type="secondary">Завжди обовʼязкова</Typography.Text>
    ) : disabled ? (
      <Typography.Text>{row.required ? 'Обовʼязкова' : 'За бажанням'}</Typography.Text>
    ) : (
      <Segmented
        size="small"
        aria-label={`Обовʼязковість «${row.documentTypeName}»`}
        options={[
          { value: 'required', label: 'Обовʼязкова' },
          { value: 'optional', label: 'За бажанням' },
        ]}
        value={row.required ? 'required' : 'optional'}
        onChange={(next) => setRequired(row.documentTypeId, next === 'required')}
      />
    );
  }
  function actionsCell(row: BasisRow) {
    return (
      <Flex gap={2} justify="end">
        {row.kind === 'group' ? (
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            aria-label={`Редагувати «${row.documentTypeName}»`}
            onClick={() => dialog.open(row.group)}
          />
        ) : null}
        <Button
          type="text"
          size="small"
          danger
          icon={<DeleteOutlined />}
          aria-label={`Прибрати «${row.documentTypeName}»`}
          onClick={() => remove(row)}
        />
      </Flex>
    );
  }

  // A narrow container keeps one wide column: the kind and the required flag sit under the name.
  const columns: ColumnsType<BasisRow> = [
    ...(isCompact
      ? [
          {
            title: 'Вимога',
            render: (_: unknown, row: BasisRow) => (
              <Flex vertical gap={8}>
                {requirementCell(row)}
                <Flex gap={8} align="center" wrap>
                  {kindCell(row)}
                  {requiredCell(row)}
                </Flex>
              </Flex>
            ),
          },
        ]
      : [
          { title: 'Поле в майстрі', render: (_: unknown, row: BasisRow) => requirementCell(row) },
          { title: 'Вид', width: 150, render: (_: unknown, row: BasisRow) => kindCell(row) },
          {
            title: 'Обовʼязковість',
            width: 220,
            render: (_: unknown, row: BasisRow) => requiredCell(row),
          },
        ]),
    ...(disabled
      ? []
      : [
          {
            key: 'actions',
            width: 80,
            align: 'right' as const,
            render: (_: unknown, row: BasisRow) => actionsCell(row),
          },
        ]),
  ];

  return (
    <Flex vertical gap={12} ref={containerRef}>
      <Flex justify="space-between" align="baseline" gap={16} wrap>
        <Typography.Text type="secondary">
          Поля, які зʼявляться в майстрі операції цього типу. Зміни діють на наступні проведення;
          проведені операції не змінюються.
        </Typography.Text>
        <Typography.Text type={isFull ? 'warning' : 'secondary'}>
          {used.size} з {maxBasisDocumentTypes} типів
        </Typography.Text>
      </Flex>
      <Table
        rowKey="key"
        size="small"
        columns={columns}
        dataSource={rows}
        pagination={false}
        locale={{ emptyText: 'Операції цього типу проводяться без документа-підстави' }}
      />
      {disabled ? null : (
        <Flex gap={8} wrap>
          <Select<string>
            aria-label="Додати тип документа"
            placeholder="Додати тип документа…"
            prefix={<PlusOutlined aria-hidden="true" />}
            style={{ flex: '1 1 240px', minWidth: 0 }}
            value={null}
            disabled={isFull}
            showSearch={{ optionFilterProp: 'label' }}
            notFoundContent="Немає типів, які можна додати"
            options={addable.map((type) => ({ value: type.id, label: type.name }))}
            onChange={addSingle}
          />
          <DocumentTypeQuickCreate
            onCreated={(created) => {
              if (!created.causesMovement) {
                notification.warning({
                  message: 'Тип документа створено, але він не може бути підставою операції',
                });
                return;
              }
              if (!isFull) addSingle(created.id);
            }}
          />
          <Button
            disabled={used.size > maxBasisDocumentTypes - 2}
            onClick={() => dialog.open({ id: crypto.randomUUID(), name: '', documentTypeIds: [] })}
          >
            Додати перелік…
          </Button>
        </Flex>
      )}
      {target ? (
        <BasisRequirementDialog
          key={dialog.session}
          group={target}
          candidates={groupCandidates}
          capacity={groupCapacity}
          onSave={saveGroup}
          onClose={dialog.close}
        />
      ) : null}
    </Flex>
  );
}
