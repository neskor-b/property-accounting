import { Button, DatePicker, Form, Input, Space } from 'antd';
import dayjs from 'dayjs';
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form';
import { ReferenceSelect } from '../../../references';
import type { DocumentFormInput } from '../../model/document-form-schema';

// The card's edit form and the creation form render exactly these six requisites (§6.1), so they
// live in one place. The generic parameter is what lets the creation form add its own fields on
// top: React Hook Form's `Control<T>` is invariant, so `Control<DocumentCreateFormInput>` is not
// assignable to `Control<DocumentFormInput>`; this one cast helper is the price of not
// duplicating six fields and their refusal wiring.
function requisiteFieldName<TValues extends DocumentFormInput>(
  name: keyof DocumentFormInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type DocumentRequisiteFieldsProps<TValues extends DocumentFormInput> = {
  // `Control`'s second type parameter, TContext, is the resolver's validation context; this
  // component never reads it, so it stays at the library's own default of `any` (an explicit
  // argument is required here only because TypeScript has no way to skip a middle type parameter
  // and reach the third). The third, TTransformedValues, is the resolver's *transformed* output,
  // which differs between the card's schema and the creation form's schema and is likewise
  // irrelevant to rendering these six fields, which only read and write raw input values by
  // path — so it is pinned to react-hook-form's own `FieldValues`, its idiom for "unconstrained
  // shape", rather than widened to `any`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<TValues, any, FieldValues>;
  readonly errors: Partial<Record<keyof DocumentFormInput, { readonly message?: string }>>;
  readonly onGenerateDocumentNumber?: () => void;
};

export function DocumentRequisiteFields<TValues extends DocumentFormInput>({
  control,
  errors,
  onGenerateDocumentNumber,
}: DocumentRequisiteFieldsProps<TValues>) {
  return (
    <>
      <Form.Item
        label="Номер документа"
        htmlFor="document-number"
        validateStatus={errors.number ? 'error' : ''}
        help={errors.number?.message}
      >
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('number')}
          render={({ field }) => {
            const value = String(field.value ?? '');
            const input = <Input id="document-number" {...field} value={value} />;

            return onGenerateDocumentNumber ? (
              <Space.Compact block>
                {input}
                <Button
                  htmlType="button"
                  disabled={value.trim().length > 0}
                  onClick={onGenerateDocumentNumber}
                >
                  Згенерувати
                </Button>
              </Space.Compact>
            ) : (
              input
            );
          }}
        />
      </Form.Item>
      <Form.Item
        label="Дата документа"
        htmlFor="document-date"
        validateStatus={errors.documentDate ? 'error' : ''}
        help={errors.documentDate?.message}
      >
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('documentDate')}
          render={({ field }) => (
            <DatePicker
              id="document-date"
              value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
              onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
              onBlur={field.onBlur}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Журнал реєстрації"
        htmlFor="document-register-id"
        validateStatus={errors.registerId ? 'error' : ''}
        help={errors.registerId?.message}
      >
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('registerId')}
          render={({ field }) => (
            <ReferenceSelect
              kind="DOCUMENT_REGISTER"
              id="document-register-id"
              label="Журнал реєстрації"
              createLabel="Створити журнал реєстрації"
              emptyMessage="Журналів реєстрації ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Номер запису в журналі"
        htmlFor="document-register-entry-number"
        validateStatus={errors.registerEntryNumber ? 'error' : ''}
        help={errors.registerEntryNumber?.message}
      >
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('registerEntryNumber')}
          render={({ field }) => <Input id="document-register-entry-number" {...field} />}
        />
      </Form.Item>
      <Form.Item
        label="Дата реєстрації"
        htmlFor="document-registered-on"
        validateStatus={errors.registeredOn ? 'error' : ''}
        help={errors.registeredOn?.message}
      >
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('registeredOn')}
          render={({ field }) => (
            <DatePicker
              id="document-registered-on"
              value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
              onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
              onBlur={field.onBlur}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
          )}
        />
      </Form.Item>
      <Form.Item label="Примітка" htmlFor="document-note">
        <Controller
          control={control}
          name={requisiteFieldName<TValues>('note')}
          render={({ field }) => <Input.TextArea id="document-note" rows={3} {...field} />}
        />
      </Form.Item>
    </>
  );
}
