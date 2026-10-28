import { DatePicker, Flex, Radio, Select } from 'antd';
import dayjs from 'dayjs';
import { useController, useFormContext, useWatch } from 'react-hook-form';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { formFieldFor, GuidanceAlert } from '../../../../renderer/lib/components';
import { BasisDocumentFields, keepAllowedChoices } from '../../../documents';
import { OperationTypeQuickCreate, useOperationTypes } from '../../../operation-types';
import { useRegistryIsEmptyQuery } from '../../api/excel-import-api';
import type { ImportFormValues } from '../../model/import-form';

const Field = formFieldFor<ImportFormValues>();

type ImportSettingsProps = {
  /** The review plans a receipt (or is not ready yet), so the receipt type is required. */
  readonly needsReceipt: boolean;
  /** The review plans a technical write-off, so a write-off type is needed. */
  readonly needsWriteOff: boolean;
};

/**
 * The import's file-wide parameters: the receipt type (required only when the review plans a
 * receipt), date and basis documents, the policy for cards already in the registry, and — only when
 * the review plans one — the write-off type.
 */
export function ImportSettings({ needsReceipt, needsWriteOff }: ImportSettingsProps) {
  const registryIsEmpty = useRegistryIsEmptyQuery().data === true;
  const types = useOperationTypes();
  const parameters = useWatch<ImportFormValues, 'parameters'>({ name: 'parameters' });
  const active = (types.data ?? []).filter((type) => type.isActive);
  const receiptType = active.find((type) => type.id === parameters.operationTypeId);
  const writeOffType = active.find((type) => type.id === parameters.writeOffOperationTypeId);
  const receiptTypes = active.filter((type) => type.primitive === 'INCOMING');
  const writeOffTypes = active.filter((type) => type.primitive === 'OUTGOING');
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const receiptBasis = useController<ImportFormValues, 'parameters.basisDocuments'>({
    name: 'parameters.basisDocuments',
  });
  const writeOffBasis = useController<ImportFormValues, 'parameters.writeOffBasisDocuments'>({
    name: 'parameters.writeOffBasisDocuments',
  });
  const typeById = (id: string) => active.find((type) => type.id === id);

  // A document whose type the newly chosen type also lists stays; the rest leave the request.
  function keepBasisOf(
    name: 'parameters.basisDocuments' | 'parameters.writeOffBasisDocuments',
    type: OperationTypeDto | undefined,
  ): void {
    setValue(name, keepAllowedChoices(getValues(name), type?.basisDocuments ?? []));
  }

  return (
    <Flex vertical gap={12}>
      {needsReceipt && receiptTypes.length === 0 ? (
        <GuidanceAlert title="Немає активного типу операції «Надходження». Створіть його кнопкою «Створити тип» біля вибору." />
      ) : null}
      <Field
        name="parameters.operationTypeId"
        id="import-operation-type"
        label="Тип операції надходження"
        required={needsReceipt}
      >
        {(field) => (
          <Flex gap={8}>
            <Select
              id="import-operation-type"
              value={field.value === '' ? undefined : field.value}
              options={receiptTypes.map((type) => ({ value: type.id, label: type.name }))}
              onChange={(next: string) => {
                field.onChange(next);
                keepBasisOf('parameters.basisDocuments', typeById(next));
              }}
              placeholder="Оберіть тип"
              style={{ width: 420, maxWidth: '100%' }}
            />
            <OperationTypeQuickCreate
              primitive="INCOMING"
              onCreated={(created) => {
                field.onChange(created.id);
                keepBasisOf('parameters.basisDocuments', created);
              }}
            />
          </Flex>
        )}
      </Field>
      <Field
        name="parameters.operationDate"
        id="import-operation-date"
        label="Дата операції"
        required
      >
        {(field) => (
          <DatePicker
            id="import-operation-date"
            format="DD.MM.YYYY"
            allowClear={false}
            value={dayjs(field.value)}
            onChange={(value) => {
              if (value !== null) field.onChange(value.format('YYYY-MM-DD'));
            }}
          />
        )}
      </Field>
      {receiptType !== undefined && receiptType.basisDocuments.length > 0 ? (
        <BasisDocumentFields
          idPrefix="import-basis"
          operationTypeId={receiptType.id}
          requirements={receiptType.basisDocuments}
          value={receiptBasis.field.value}
          onChange={receiptBasis.field.onChange}
          onBlur={receiptBasis.field.onBlur}
          errors={receiptBasis.formState.errors.parameters?.basisDocuments}
        />
      ) : null}

      {registryIsEmpty ? null : (
        <Field
          name="parameters.existingCardPolicy"
          id="import-policy"
          label="Картки, що вже є в обліку"
        >
          {(field) => (
            <Radio.Group
              id="import-policy"
              value={field.value}
              onChange={(event) => field.onChange(event.target.value)}
              options={[
                { value: 'SKIP', label: 'Залишити як в обліку' },
                { value: 'SET_TO_FILE', label: 'Привести до файла' },
              ]}
            />
          )}
        </Field>
      )}

      {needsWriteOff ? (
        <>
          <GuidanceAlert title="Приведення до файла списує різницю зі зберігання технічною операцією. Оберіть її тип." />
          <Field
            name="parameters.writeOffOperationTypeId"
            id="import-write-off-type"
            label="Тип операції списання"
            required
          >
            {(field) => (
              <Flex gap={8}>
                <Select
                  id="import-write-off-type"
                  value={field.value === '' ? undefined : field.value}
                  options={writeOffTypes.map((type) => ({ value: type.id, label: type.name }))}
                  onChange={(next: string) => {
                    field.onChange(next);
                    keepBasisOf('parameters.writeOffBasisDocuments', typeById(next));
                  }}
                  placeholder="Оберіть тип"
                  style={{ width: 420, maxWidth: '100%' }}
                />
                <OperationTypeQuickCreate
                  primitive="OUTGOING"
                  onCreated={(created) => {
                    field.onChange(created.id);
                    keepBasisOf('parameters.writeOffBasisDocuments', created);
                  }}
                />
              </Flex>
            )}
          </Field>
          {writeOffType !== undefined && writeOffType.basisDocuments.length > 0 ? (
            <BasisDocumentFields
              idPrefix="import-write-off-basis"
              operationTypeId={writeOffType.id}
              requirements={writeOffType.basisDocuments}
              value={writeOffBasis.field.value}
              onChange={writeOffBasis.field.onChange}
              onBlur={writeOffBasis.field.onBlur}
              errors={writeOffBasis.formState.errors.parameters?.writeOffBasisDocuments}
            />
          ) : null}
        </>
      ) : null}
    </Flex>
  );
}
