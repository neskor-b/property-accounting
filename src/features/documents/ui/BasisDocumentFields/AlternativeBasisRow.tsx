import { Button, Flex, Form, Typography } from 'antd';
import { useState } from 'react';
import {
  useController,
  useFormContext,
  useWatch,
  type FieldPathValue,
  type FieldPath,
  type FieldPathByValue,
  type FieldValues,
} from 'react-hook-form';
import type { DocumentDto } from '../../../../shared/documents/contract';
import type { OperationTypeBasisDocumentGroupDto } from '../../../../shared/operation-types/contract';
import { SearchSelect, type SearchSelectOption } from '../../../../renderer/lib/components';
import { useDocumentOptionSource, useDocumentLabel } from '../../api/document-api';
import { basisGroupFieldName, type BasisDocumentChoice } from '../../lib/basis-document-choice';
import { DocumentCreateModal } from '../DocumentCreateModal';

type AlternativeBasisRowProps<Input extends FieldValues> = {
  readonly id: string;
  readonly choicePath: FieldPathByValue<Input, BasisDocumentChoice>;
  readonly group: OperationTypeBasisDocumentGroupDto;
};

/**
 * One exact-one field. Selection lives solely in the type-keyed choice record; the separate empty
 * RHF anchor names and focuses this select for group failures. Loading never changes choices.
 */
export function AlternativeBasisRow<Input extends FieldValues>({
  id,
  choicePath,
  group,
}: AlternativeBasisRowProps<Input>) {
  const { getValues, setValue, clearErrors } = useFormContext<Input>();
  const choice = useWatch<Input>({ name: choicePath }) as BasisDocumentChoice;
  const selected = group.documentTypes.filter((type) => (choice[type.documentTypeId] ?? '') !== '');
  const value = selected.length === 1 ? choice[selected[0].documentTypeId] : '';
  const anchor = basisGroupFieldName(choicePath, group.id) as FieldPath<Input>;
  const {
    field: { ref, onBlur },
    fieldState,
  } = useController<Input>({
    name: anchor,
    defaultValue: '' as FieldPathValue<Input, FieldPath<Input>>,
  });
  const [creatingTypeId, setCreatingTypeId] = useState<string | null>(null);
  const documents = useDocumentOptionSource({
    selectedValue: value,
    documentTypeIds: group.documentTypes.map((type) => type.documentTypeId),
    toOption: (document) => ({
      value: document.id,
      label: `${document.documentTypeName} ${document.number ?? 'без номера'} від ${document.documentDate ?? 'без дати'}`,
    }),
  });
  const groupedOptions = group.documentTypes
    .map((type) => ({
      key: type.documentTypeId,
      label: type.documentTypeName,
      options: documents.options.filter(
        (option): option is SearchSelectOption =>
          'value' in option &&
          option !== documents.retainedOption &&
          documents.documentTypeIdOf(option.value) === type.documentTypeId,
      ),
    }))
    .filter((group) => group.options.length > 0);

  function choose(documentId: string, documentTypeId: string | null): void {
    if (documentId !== '' && documentTypeId === null) return;
    const current = getValues(choicePath) as BasisDocumentChoice;
    const next = Object.fromEntries(
      Object.entries(current).filter(
        ([id]) => !group.documentTypes.some((type) => type.documentTypeId === id),
      ),
    );
    if (documentId !== '' && documentTypeId !== null) next[documentTypeId] = documentId;
    // Only explicit selection/clearing replaces sibling choices; a historical conflict stays visible.
    setValue(choicePath, next as never, { shouldDirty: true, shouldValidate: true });
    clearErrors(anchor);
  }

  const activeTypes = group.documentTypes.filter((type) => type.documentTypeIsActive);
  const createActions = (
    <Flex vertical align="start">
      {activeTypes.map((type) => (
        <Button
          key={type.documentTypeId}
          type="link"
          size="small"
          onClick={() => setCreatingTypeId(type.documentTypeId)}
        >
          Створити: {type.documentTypeName}
        </Button>
      ))}
      {activeTypes.length === 0 ? (
        <Typography.Text type="secondary">
          Типи неактивні: можна вибрати лише наявні документи
        </Typography.Text>
      ) : null}
    </Flex>
  );
  return (
    <Form.Item
      label={group.name}
      htmlFor={id}
      required
      validateStatus={fieldState.error || selected.length > 1 ? 'error' : ''}
      help={
        fieldState.error?.message ??
        (selected.length > 1
          ? 'У переліку вибрано кілька документів. Приберіть зайві або виберіть один документ.'
          : undefined)
      }
      extra={group.documentTypes.map((type) => type.documentTypeName).join(', ')}
      style={{ marginBottom: 0 }}
    >
      <SearchSelect
        ref={ref}
        id={id}
        label={group.name}
        placeholder="Оберіть один документ"
        source={{
          ...documents,
          options: documents.retainedOption
            ? [documents.retainedOption, ...groupedOptions]
            : groupedOptions,
        }}
        value={value}
        onChange={(id) => choose(id, documents.documentTypeIdOf(id))}
        onBlur={onBlur}
        emptyNotice={
          <>
            <Typography.Text type="secondary">Документів дозволених типів ще немає</Typography.Text>
            {activeTypes.length === 0 ? (
              <Typography.Text type="secondary">
                Типи неактивні: можна вибрати лише наявні документи
              </Typography.Text>
            ) : null}
          </>
        }
        popupAction={createActions}
      />
      {selected.length > 1 ? (
        <Flex vertical gap={8}>
          {selected.map((type) => (
            <ConflictChoice
              key={type.documentTypeId}
              documentType={type}
              documentId={choice[type.documentTypeId]}
              onRemove={() => {
                const current = getValues(choicePath) as BasisDocumentChoice;
                setValue(
                  choicePath,
                  Object.fromEntries(
                    Object.entries(current).filter(([id]) => id !== type.documentTypeId),
                  ) as never,
                  { shouldDirty: true, shouldValidate: true },
                );
                clearErrors(anchor);
              }}
            />
          ))}
        </Flex>
      ) : null}
      {creatingTypeId === null ? null : (
        <DocumentCreateModal
          key={creatingTypeId}
          open
          documentTypeId={creatingTypeId}
          onClose={() => setCreatingTypeId(null)}
          onCreated={(document: DocumentDto) => {
            choose(document.id, document.documentTypeId);
            setCreatingTypeId(null);
          }}
        />
      )}
    </Form.Item>
  );
}

function ConflictChoice({
  documentType,
  documentId,
  onRemove,
}: {
  readonly documentType: OperationTypeBasisDocumentGroupDto['documentTypes'][number];
  readonly documentId: string;
  readonly onRemove: () => void;
}) {
  const document = useDocumentLabel(documentId);
  return (
    <Flex align="center" gap={8}>
      <Typography.Text>
        {document.isMissing ? 'Документ не знайдено' : (document.label ?? '…')}
      </Typography.Text>
      <Button onClick={onRemove} aria-label={`Прибрати «${documentType.documentTypeName}»`}>
        Прибрати
      </Button>
    </Flex>
  );
}
