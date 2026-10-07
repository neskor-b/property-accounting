import { Button, Form, Typography } from 'antd';
import { useState } from 'react';
import { useController, useFormContext, useWatch } from 'react-hook-form';
import { SearchSelect } from '../../../../renderer/lib/components';
import {
  DocumentCreateModal,
  formatDocumentLabel,
  useDocumentOptionSource,
} from '../../../documents';
import type { InventoryCreateFormInput } from '../../model/inventory-create-schema';

/**
 * Picks or creates the one document attached to the new card by hand (§8.2.1). It is not the
 * basis of the opening operation, so any document type is offered. Reads the surrounding
 * `FormProvider`. Uses its own `Form.Item` rather than `FormField`, because the label carries a
 * tooltip that `FormField` does not offer.
 */
export function AttachedDocumentField() {
  const [isCreating, setIsCreating] = useState(false);
  const { control } = useFormContext<InventoryCreateFormInput>();
  const { field, fieldState } = useController({ control, name: 'attachedDocumentId' });
  const error = fieldState.error?.message;
  const operationDate = useWatch({ control, name: 'operationDate' });
  const documents = useDocumentOptionSource({
    selectedValue: field.value,
    toOption: (document) => ({ value: document.id, label: formatDocumentLabel(document) }),
  });
  const createAction = (
    <Button type="link" size="small" onClick={() => setIsCreating(true)}>
      Створити документ
    </Button>
  );

  return (
    <Form.Item
      label="Прикріплений документ"
      tooltip="Документ, який просто додається до картки майна й видно на її вкладці «Документи». Він не впливає на облік. Документ-підстава, навпаки, обирається для операції надходження вище: він обґрунтовує саму операцію, а для деяких типів операцій без нього не можна провести."
      htmlFor="inventory-attached-document"
      validateStatus={error ? 'error' : ''}
      help={error}
    >
      <SearchSelect
        id="inventory-attached-document"
        label="Прикріплений документ"
        placeholder="Не вказано"
        source={documents}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        emptyNotice={
          <>
            <Typography.Text type="secondary">Документів ще немає</Typography.Text>
            {createAction}
          </>
        }
        popupAction={createAction}
      />
      <DocumentCreateModal
        open={isCreating}
        onClose={() => setIsCreating(false)}
        onCreated={(document) => {
          field.onChange(document.id);
          setIsCreating(false);
        }}
        initialDocumentDate={operationDate}
      />
    </Form.Item>
  );
}
