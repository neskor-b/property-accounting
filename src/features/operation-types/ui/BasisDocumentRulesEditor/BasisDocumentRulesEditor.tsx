import { maxBasisDocumentTypes } from '../../../../shared/operation-types/basis-document-policy';
import { useState } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import {
  App as AntdApp,
  Button,
  Card,
  Checkbox,
  Dropdown,
  Flex,
  Form,
  Input,
  Segmented,
  Select,
  Tag,
  Typography,
} from 'antd';
import type {
  BasisDocumentGroupRule,
  BasisDocumentRule,
} from '../../../../shared/operation-types/contract';
import { DocumentTypeQuickCreate, useDocumentTypes } from '../../../document-types';
import { compareBasisDocuments } from '../../../../shared/operation-types/basis-document-order';
import { compareBasisRules } from '../../lib/basis-document-order';
import styles from './BasisDocumentRulesEditor.module.css';

type BasisDocumentRulesEditorProps = {
  readonly value: readonly BasisDocumentRule[];
  /** Receives the whole list in basis order, so equal lists compare equal. */
  readonly onChange: (next: readonly BasisDocumentRule[]) => void;
  readonly groups: readonly BasisDocumentGroupRule[];
  readonly onGroupsChange: (groups: readonly BasisDocumentGroupRule[]) => void;
  readonly disabled?: boolean;
};

type Requirement = 'required' | 'optional';

const requirementOptions: { value: Requirement; label: string }[] = [
  { value: 'required', label: 'Обовʼязковий' },
  { value: 'optional', label: 'За бажанням' },
];

/**
 * The basis list of an operation type (§5.1.1), shared by the create window and the type card: a row
 * per single type with its required switch, and named exact-one groups with a searchable checklist.
 * Adding excludes types already used by either requirement set; preview follows basis order.
 * Controlled; names and states of document types come from the document types catalog. An inactive
 * type already in the list stays a row and can only be removed.
 */
export function BasisDocumentRulesEditor({
  value,
  onChange,
  groups,
  onGroupsChange,
  disabled = false,
}: BasisDocumentRulesEditorProps) {
  const [adding, setAdding] = useState<'single' | null>(null);
  const { notification } = AntdApp.useApp();
  const documentTypes = useDocumentTypes(true).data ?? [];
  const typeById = new Map(documentTypes.map((type) => [type.id, type]));
  const nameOf = (id: string) => typeById.get(id)?.name ?? '';
  const rules = [...value].sort((left, right) => compareBasisRules(left, right, nameOf));
  const editorRows = [
    ...rules.map((rule) => ({
      kind: 'single' as const,
      rule,
      ...rule,
      documentTypeName: nameOf(rule.documentTypeId),
      explanation: null,
    })),
    ...groups.map((group) => ({
      kind: 'group' as const,
      group,
      documentTypeId: group.id,
      documentTypeName: group.name || 'Назва поля',
      required: true,
      explanation: 'Потрібен один документ будь-якого з вибраних типів',
    })),
  ].sort(compareBasisDocuments);
  const used = new Set([
    ...value.map((rule) => rule.documentTypeId),
    ...groups.flatMap((group) => group.documentTypeIds),
  ]);
  const atCapacity = used.size >= maxBasisDocumentTypes;
  const candidates = documentTypes.filter(
    (type) => type.isActive && type.causesMovement && !used.has(type.id),
  );

  function change(next: readonly BasisDocumentRule[], name = nameOf): void {
    onChange([...next].sort((left, right) => compareBasisRules(left, right, name)));
  }

  function add(documentTypeId: string, name = nameOf): void {
    if (atCapacity) return;
    change([...value, { documentTypeId, required: false }], name);
  }

  return (
    <div className={styles.editor}>
      {rules.length === 0 && groups.length === 0 ? (
        <Typography.Text type="secondary">
          Операції цього типу проводяться без документа-підстави
        </Typography.Text>
      ) : (
        <ul className={styles.rows}>
          {editorRows.map((row) => {
            if (row.kind === 'group') {
              const { group } = row;
              return (
                <li key={group.id}>
                  <AlternativeRuleEditor
                    key={group.id}
                    group={group}
                    candidates={documentTypes.filter(
                      (type) =>
                        group.documentTypeIds.includes(type.id) ||
                        (type.isActive && type.causesMovement && !used.has(type.id) && !atCapacity),
                    )}
                    disabled={disabled}
                    onChange={(next) =>
                      onGroupsChange(
                        groups.map((current) => (current.id === next.id ? next : current)),
                      )
                    }
                    onRemove={() =>
                      onGroupsChange(groups.filter((current) => current.id !== group.id))
                    }
                  />
                </li>
              );
            }
            const { rule } = row;
            const documentType = typeById.get(rule.documentTypeId);
            const name = documentType?.name ?? 'Тип документа';
            const isInactive = documentType !== undefined && !documentType.isActive;
            return (
              <li key={rule.documentTypeId} className={styles.row}>
                <div className={styles.name}>
                  <Typography.Text>{name}</Typography.Text>
                  <Tag>Конкретний тип</Tag>
                  {isInactive ? (
                    <>
                      {' '}
                      <Tag>Неактивний</Tag>
                      <Typography.Text type="secondary" className={styles.note}>
                        Нові документи цього типу не створюються
                      </Typography.Text>
                    </>
                  ) : null}
                </div>
                <Segmented<Requirement>
                  size="small"
                  aria-label={`Обовʼязковість «${name}»`}
                  options={requirementOptions}
                  value={rule.required ? 'required' : 'optional'}
                  disabled={disabled}
                  onChange={(requirement) =>
                    change(
                      value.map((current) =>
                        current.documentTypeId === rule.documentTypeId
                          ? { ...current, required: requirement === 'required' }
                          : current,
                      ),
                    )
                  }
                />
                <Button
                  type="text"
                  size="small"
                  icon={<CloseOutlined aria-hidden="true" />}
                  aria-label={`Прибрати «${name}»`}
                  disabled={disabled}
                  onClick={() =>
                    change(
                      value.filter((current) => current.documentTypeId !== rule.documentTypeId),
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
      {disabled ? null : (
        <Flex vertical gap={8}>
          <Dropdown
            menu={{
              items: [
                { key: 'single', label: 'Конкретний тип документа', disabled: atCapacity },
                {
                  key: 'group',
                  label: 'Один із переліку',
                  disabled: used.size > maxBasisDocumentTypes - 2,
                },
              ],
              onClick: ({ key }) => {
                if (key === 'single') setAdding('single');
                else
                  onGroupsChange([
                    ...groups,
                    { id: crypto.randomUUID(), name: '', documentTypeIds: [] },
                  ]);
              },
            }}
          >
            <Button>Додати підставу</Button>
          </Dropdown>
          {adding === 'single' ? (
            <div className={styles.add}>
              <Select<string | null>
                className={styles.addSelect}
                aria-label="Конкретний тип документа"
                placeholder="Оберіть тип документа"
                value={null}
                showSearch={{ optionFilterProp: 'label' }}
                options={candidates.map((type) => ({ value: type.id, label: type.name }))}
                notFoundContent="Немає доступних активних типів"
                onChange={(id) => {
                  if (id !== null) {
                    add(id);
                    setAdding(null);
                  }
                }}
              />
              <DocumentTypeQuickCreate
                onCreated={(created) => {
                  if (!created.causesMovement) {
                    notification.warning({
                      message: 'Тип документа створено, але він не може бути підставою операції',
                    });
                    return;
                  }
                  add(created.id, (id) => (id === created.id ? created.name : nameOf(id)));
                  setAdding(null);
                }}
              />
            </div>
          ) : null}
          {atCapacity ? (
            <Typography.Text type="secondary">
              Досягнуто межі: {maxBasisDocumentTypes} типів документів-підстав
            </Typography.Text>
          ) : null}
        </Flex>
      )}
      {rules.length === 0 && groups.length === 0 ? null : (
        <Card size="small" title="Так виглядатиме в майстрі">
          {/* No element of its own: the editor may sit inside another form. */}
          <Form layout="vertical" component={false} disabled>
            {editorRows.map((preview) => (
              <Form.Item
                key={preview.documentTypeId}
                label={preview.documentTypeName}
                required={preview.required}
                extra={preview.explanation}
                className={styles.previewField}
              >
                <Select placeholder="Оберіть документ" />
              </Form.Item>
            ))}
          </Form>
        </Card>
      )}
    </div>
  );
}

/** One alternative requirement; form values stay in the controlled editor, search is ephemeral. */
function AlternativeRuleEditor({
  group,
  candidates,
  disabled,
  onChange,
  onRemove,
}: {
  readonly group: BasisDocumentGroupRule;
  readonly candidates: readonly { id: string; name: string; isActive: boolean }[];
  readonly disabled: boolean;
  readonly onChange: (group: BasisDocumentGroupRule) => void;
  readonly onRemove: () => void;
}) {
  const [query, setQuery] = useState('');
  return (
    <Card
      size="small"
      title={<Tag>Один із переліку</Tag>}
      extra={
        <Button
          disabled={disabled}
          onClick={onRemove}
          aria-label={`Прибрати перелік «${group.name || 'Без назви'}»`}
        >
          Прибрати
        </Button>
      }
    >
      <Flex vertical gap={12}>
        <Form.Item label="Назва поля" required style={{ marginBottom: 0 }}>
          <Input
            aria-label="Назва поля переліку"
            value={group.name}
            maxLength={200}
            disabled={disabled}
            onChange={(event) => onChange({ ...group, name: event.target.value })}
          />
        </Form.Item>
        <Typography.Text type="secondary">
          Потрібен один документ будь-якого з вибраних типів
        </Typography.Text>
        <Flex wrap gap={4}>
          {group.documentTypeIds.map((id) => (
            <Tag key={id}>{candidates.find((type) => type.id === id)?.name ?? 'Тип документа'}</Tag>
          ))}
        </Flex>
        <Input.Search
          aria-label={`Пошук типів для «${group.name || 'переліку'}»`}
          placeholder="Пошук типів документів"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          disabled={disabled}
        />
        <Flex vertical gap={8}>
          {candidates
            .filter((type) =>
              type.name.toLocaleLowerCase('uk-UA').includes(query.toLocaleLowerCase('uk-UA')),
            )
            .map((type) => (
              <Checkbox
                key={type.id}
                checked={group.documentTypeIds.includes(type.id)}
                disabled={disabled}
                onChange={(event) =>
                  onChange({
                    ...group,
                    documentTypeIds: event.target.checked
                      ? [...group.documentTypeIds, type.id]
                      : group.documentTypeIds.filter((id) => id !== type.id),
                  })
                }
              >
                {type.name}
                {type.isActive ? null : ' · Неактивний'}
              </Checkbox>
            ))}
        </Flex>
        {group.documentTypeIds.length < 2 ? (
          <Typography.Text type="warning">Оберіть щонайменше два типи документа</Typography.Text>
        ) : null}
      </Flex>
    </Card>
  );
}
