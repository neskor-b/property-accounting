import { maxBasisDocumentTypes } from '../../../../shared/operation-types/basis-document-policy';
import { CloseOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Card, Form, Segmented, Select, Tag, Typography } from 'antd';
import type { BasisDocumentRule } from '../../../../shared/operation-types/contract';
import { DocumentTypeQuickCreate, useDocumentTypes } from '../../../document-types';
import { compareBasisRules } from '../../lib/basis-document-order';
import styles from './BasisDocumentRulesEditor.module.css';

type BasisDocumentRulesEditorProps = {
  readonly value: readonly BasisDocumentRule[];
  /** Receives the whole list in basis order, so equal lists compare equal. */
  readonly onChange: (next: readonly BasisDocumentRule[]) => void;
  readonly disabled?: boolean;
};

type Requirement = 'required' | 'optional';

const requirementOptions: { value: Requirement; label: string }[] = [
  { value: 'required', label: 'Обовʼязковий' },
  { value: 'optional', label: 'За бажанням' },
];

/**
 * The basis list of an operation type (§5.1.1), shared by the create window and the type card: a row
 * per document type with its «Обовʼязковий | За бажанням» switch, adding an active type that can be a
 * basis, creating a document type in place, and a disabled preview of the wizard's fields.
 * Controlled; names and states of document types come from the document types catalog. An inactive
 * type already in the list stays a row and can only be removed.
 */
export function BasisDocumentRulesEditor({
  value,
  onChange,
  disabled = false,
}: BasisDocumentRulesEditorProps) {
  const { notification } = AntdApp.useApp();
  const documentTypes = useDocumentTypes(true).data ?? [];
  const typeById = new Map(documentTypes.map((type) => [type.id, type]));
  const nameOf = (id: string) => typeById.get(id)?.name ?? '';
  const rules = [...value].sort((left, right) => compareBasisRules(left, right, nameOf));
  const atCapacity = value.length >= maxBasisDocumentTypes;
  const candidates = documentTypes.filter(
    (type) =>
      type.isActive &&
      type.causesMovement &&
      !value.some((rule) => rule.documentTypeId === type.id),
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
      {rules.length === 0 ? (
        <Typography.Text type="secondary">
          Операції цього типу проводяться без документа-підстави
        </Typography.Text>
      ) : (
        <ul className={styles.rows}>
          {rules.map((rule) => {
            const documentType = typeById.get(rule.documentTypeId);
            const name = documentType?.name ?? 'Тип документа';
            const isInactive = documentType !== undefined && !documentType.isActive;
            return (
              <li key={rule.documentTypeId} className={styles.row}>
                <div className={styles.name}>
                  <Typography.Text>{name}</Typography.Text>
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
        <div className={styles.add}>
          {atCapacity ? (
            <Typography.Text type="secondary">
              Досягнуто межі: {maxBasisDocumentTypes} типів документів-підстав
            </Typography.Text>
          ) : candidates.length === 0 ? (
            <Typography.Text type="secondary">
              Немає активних типів документів, які можуть бути підставою операції
            </Typography.Text>
          ) : (
            <Select<string | null>
              className={styles.addSelect}
              aria-label="Додати тип документа"
              placeholder="Додати тип документа"
              value={null}
              showSearch={{ optionFilterProp: 'label' }}
              options={candidates.map((type) => ({ value: type.id, label: type.name }))}
              onChange={(documentTypeId) => {
                if (documentTypeId !== null) add(documentTypeId);
              }}
            />
          )}
          {atCapacity ? null : (
            <DocumentTypeQuickCreate
              onCreated={(created) => {
                if (!created.causesMovement) {
                  notification.warning({
                    message: 'Тип документа створено, але він не може бути підставою операції',
                  });
                  return;
                }
                // The catalog has not refetched yet, so the new type's name comes from the result.
                add(created.id, (id) => (id === created.id ? created.name : nameOf(id)));
              }}
            />
          )}
        </div>
      )}
      {rules.length === 0 ? null : (
        <Card size="small" title="Так виглядатиме в майстрі">
          {/* No element of its own: the editor may sit inside another form. */}
          <Form layout="vertical" component={false} disabled>
            {rules.map((rule) => (
              <Form.Item
                key={rule.documentTypeId}
                label={typeById.get(rule.documentTypeId)?.name ?? 'Тип документа'}
                required={rule.required}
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
