import { Button, Form, Typography } from 'antd';
import { useState } from 'react';
import { Controller, useWatch, type Control, type FieldValues } from 'react-hook-form';
import { InfoHint, SearchSelect } from '../../../../renderer/lib/components';
import {
  DocumentCreateModal,
  formatDocumentLabel,
  useDocumentOptionSource,
} from '../../../documents';
import type { InventoryCreateFormInput } from '../../model/inventory-create-schema';

type AttachedDocumentFieldProps = {
  // Same typing rationale as `InitialBalanceFields`: the form's resolver output type is not the
  // library default.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<InventoryCreateFormInput, any, FieldValues>;
  readonly error?: string;
};

/**
 * Picks or creates the one document attached to the new card by hand (§8.2.1). It is not the
 * basis of the opening operation, so any document type is offered.
 */
export function AttachedDocumentField({ control, error }: AttachedDocumentFieldProps) {
  const [isCreating, setIsCreating] = useState(false);
  const operationDate = useWatch({ control, name: 'operationDate' });
  const selectedValue = useWatch({ control, name: 'attachedDocumentId' });
  const documents = useDocumentOptionSource({
    selectedValue,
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
      <Controller
        control={control}
        name="attachedDocumentId"
        render={({ field }) => (
          <>
            <SearchSelect
              id="inventory-attached-document"
              label="Прикріплений документ"
              placeholder="Не вказано"
              source={documents}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={false}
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
          </>
        )}
      />
    </Form.Item>
  );
}
