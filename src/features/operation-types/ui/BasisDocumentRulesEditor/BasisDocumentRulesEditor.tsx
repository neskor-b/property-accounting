import { DeleteOutlined, EditOutlined, InfoCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Dropdown, Flex, Tag, Typography } from 'antd';
import type {
  BasisDocumentGroupRule,
  BasisDocumentRule,
} from '../../../../shared/operation-types/contract';
import { maxBasisDocumentTypes } from '../../../../shared/operation-types/basis-document-policy';
import { compareBasisDocuments } from '../../../../shared/operation-types/basis-document-order';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { useDocumentTypes } from '../../../document-types';
import { compareBasisRules } from '../../lib/basis-document-order';
import { BasisRequirementDialog, type BasisRequirementDraft } from './BasisRequirementDialog';
import styles from './BasisDocumentRulesEditor.module.css';

/** Summary cards in basis order; editable drafts open on demand and apply to the parent RHF form. */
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
  const dialog = useModalTarget<BasisRequirementDraft>();
  const documentTypes = useDocumentTypes(true).data ?? [];
  const nameOf = (id: string) =>
    documentTypes.find((type) => type.id === id)?.name ?? 'Тип документа';
  const used = new Set([
    ...value.map((rule) => rule.documentTypeId),
    ...groups.flatMap((group) => group.documentTypeIds),
  ]);
  const target = dialog.target;
  const editingIds =
    target?.kind === 'single'
      ? [target.rule.documentTypeId]
      : (target?.group.documentTypeIds ?? []);
  const capacity =
    maxBasisDocumentTypes - used.size + editingIds.filter((id) => used.has(id)).length;
  const candidates = documentTypes.filter(
    (type) =>
      editingIds.includes(type.id) || (type.isActive && type.causesMovement && !used.has(type.id)),
  );
  const rows = [
    ...value.map((rule) => ({
      kind: 'single' as const,
      rule,
      documentTypeId: rule.documentTypeId,
      documentTypeName: nameOf(rule.documentTypeId),
      required: rule.required,
    })),
    ...groups.map((group) => ({
      kind: 'group' as const,
      group,
      documentTypeId: group.id,
      documentTypeName: group.name,
      required: true,
    })),
  ].sort(compareBasisDocuments);
  function save(draft: BasisRequirementDraft): void {
    if (draft.kind === 'single') {
      const previousId = target?.kind === 'single' ? target.rule.documentTypeId : '';
      onChange(
        [...value.filter((rule) => rule.documentTypeId !== previousId), draft.rule].sort(
          (left, right) => compareBasisRules(left, right, nameOf),
        ),
      );
    } else onGroupsChange([...groups.filter((group) => group.id !== draft.group.id), draft.group]);
    dialog.close();
  }
  return (
    <div className={styles.editor}>
      <div className={styles.header}>
        <Typography.Text strong>Документи-підстави</Typography.Text>
        {disabled ? null : (
          <Dropdown
            menu={{
              items: [
                {
                  key: 'single',
                  label: 'Конкретний тип документа',
                  disabled: used.size >= maxBasisDocumentTypes,
                },
                {
                  key: 'group',
                  label: 'Один із переліку',
                  disabled: used.size > maxBasisDocumentTypes - 2,
                },
              ],
              onClick: ({ key }) =>
                dialog.open(
                  key === 'single'
                    ? { kind: 'single', rule: { documentTypeId: '', required: false } }
                    : {
                        kind: 'group',
                        group: { id: crypto.randomUUID(), name: '', documentTypeIds: [] },
                      },
                ),
            }}
          >
            <Button type="text" icon={<PlusOutlined />}>
              Додати підставу
            </Button>
          </Dropdown>
        )}
      </div>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        Поля, які зʼявляться в майстрі операції цього типу.
      </Typography.Paragraph>
      {rows.length === 0 ? (
        <Typography.Text type="secondary">
          Операції цього типу проводяться без документа-підстави
        </Typography.Text>
      ) : (
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li
              key={row.documentTypeId}
              className={`${styles.row} ${row.kind === 'group' ? styles.alternative : ''}`}
            >
              <div className={styles.titleRow}>
                <Typography.Text className={styles.name}>{row.documentTypeName}</Typography.Text>
                {disabled ? null : (
                  <Flex gap={8}>
                    <Button
                      type="text"
                      size="small"
                      icon={<EditOutlined />}
                      aria-label={`Редагувати «${row.documentTypeName}»`}
                      onClick={() =>
                        dialog.open(
                          row.kind === 'single'
                            ? { kind: 'single', rule: row.rule }
                            : { kind: 'group', group: row.group },
                        )
                      }
                    />
                    <Button
                      type="text"
                      size="small"
                      icon={<DeleteOutlined />}
                      aria-label={`Прибрати «${row.documentTypeName}»`}
                      onClick={() =>
                        row.kind === 'single'
                          ? onChange(
                              value.filter(
                                (rule) => rule.documentTypeId !== row.rule.documentTypeId,
                              ),
                            )
                          : onGroupsChange(groups.filter((group) => group.id !== row.group.id))
                      }
                    />
                  </Flex>
                )}
              </div>
              <Flex gap={8} wrap>
                <Tag className={row.kind === 'group' ? styles.primaryTag : styles.tag}>
                  {row.kind === 'group' ? 'Один із переліку' : 'Конкретний тип'}
                </Tag>
                <Tag className={row.required ? styles.tag : `${styles.tag} ${styles.optional}`}>
                  {row.required ? 'Обовʼязкова' : 'За бажанням'}
                </Tag>
              </Flex>
              {row.kind === 'group' ? (
                <>
                  <Typography.Text>Допустимі типи документів:</Typography.Text>
                  <Flex wrap gap={8}>
                    {row.group.documentTypeIds.map((id) => (
                      <Tag key={id} className={styles.tag}>
                        {nameOf(id)}
                        {documentTypes.find((type) => type.id === id)?.isActive === false
                          ? ' · Неактивний'
                          : ''}
                      </Tag>
                    ))}
                  </Flex>
                  <div className={styles.explanation}>
                    <InfoCircleOutlined /> Під час внесення операції потрібно вибрати один документ
                    будь-якого з цих типів.
                  </div>
                </>
              ) : documentTypes.find((type) => type.id === row.rule.documentTypeId)?.isActive ===
                false ? (
                <Typography.Text type="secondary">
                  Неактивний · Нові документи цього типу не створюються
                </Typography.Text>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {used.size >= maxBasisDocumentTypes ? (
        <Typography.Text type="secondary">
          Досягнуто межі: {maxBasisDocumentTypes} типів документів-підстав
        </Typography.Text>
      ) : null}
      {target ? (
        <BasisRequirementDialog
          key={dialog.session}
          target={target}
          candidates={candidates}
          capacity={capacity}
          onSave={save}
          onClose={dialog.close}
        />
      ) : null}
    </div>
  );
}
