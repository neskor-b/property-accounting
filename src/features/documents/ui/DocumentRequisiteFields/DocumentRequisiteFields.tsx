import { Button, Col, DatePicker, Input, Row, Space } from 'antd';
import type { ReactNode } from 'react';
import dayjs from 'dayjs';
import { FormSection, formFieldFor } from '../../../../renderer/lib/components';
import { ReferenceSelect } from '../../../references';
import type {
  DocumentFormInput,
  DocumentTypeRequisiteRequirements,
} from '../../model/document-form-schema';

// The card's edit form and the creation form both extend this shape, so the set reads either as it.
const Field = formFieldFor<DocumentFormInput>();

type DocumentRequisiteFieldsProps = {
  readonly onGenerateDocumentNumber?: () => void;
  // The chosen type's requisite flags mark the required fields before the first submit; the
  // schema built from the same flags stays the rule. `null` while no type is chosen yet.
  readonly requirements: DocumentTypeRequisiteRequirements | null;
  // The type (and, on creation, the status) fields head the first section: they decide which
  // requisites below are required, so they belong next to them rather than in a section of
  // their own. Each form owns its own type control — creation picks it, the card shows it locked.
  readonly typeFields: ReactNode;
};

/**
 * The six requisites the card's edit form and the creation form both show (§6.1). Reads the
 * surrounding `FormProvider`.
 */
export function DocumentRequisiteFields({
  onGenerateDocumentNumber,
  requirements,
  typeFields,
}: DocumentRequisiteFieldsProps) {
  return (
    <>
      <FormSection
        title="Документ"
        description="Тип визначає, які реквізити документа обов’язкові."
      >
        {typeFields}
        <Row gutter={16}>
          <Col span={14}>
            <Field
              name="number"
              id="document-number"
              label="Номер документа"
              required={requirements?.requiresNumber ?? false}
            >
              {(field) => {
                const input = <Input id="document-number" {...field} />;

                return onGenerateDocumentNumber ? (
                  <Space.Compact block>
                    {input}
                    <Button
                      htmlType="button"
                      disabled={field.value.trim().length > 0}
                      onClick={onGenerateDocumentNumber}
                    >
                      Згенерувати
                    </Button>
                  </Space.Compact>
                ) : (
                  input
                );
              }}
            </Field>
          </Col>
          <Col span={10}>
            <Field
              name="documentDate"
              id="document-date"
              label="Дата документа"
              required={requirements?.requiresDocumentDate ?? false}
            >
              {(field) => (
                <DatePicker
                  id="document-date"
                  value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
                  onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
                  onBlur={field.onBlur}
                  format="DD.MM.YYYY"
                  placeholder="Оберіть дату"
                  style={{ width: '100%' }}
                />
              )}
            </Field>
          </Col>
        </Row>
        <Field name="note" id="document-note" label="Примітка">
          {(field) => (
            <Input.TextArea
              id="document-note"
              autoSize={{ minRows: 2, maxRows: 6 }}
              placeholder="Необов’язково"
              {...field}
            />
          )}
        </Field>
      </FormSection>
      <FormSection title="Реєстрація" description="Де й коли документ зареєстровано в журналі.">
        <Field
          name="registerId"
          id="document-register-id"
          label="Журнал реєстрації"
          required={requirements?.requiresRegister ?? false}
        >
          {(field) => (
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
        </Field>
        <Row gutter={16}>
          <Col span={14}>
            <Field
              name="registerEntryNumber"
              id="document-register-entry-number"
              label="Номер запису в журналі"
              required={requirements?.requiresRegisterEntryNumber ?? false}
            >
              {(field) => <Input id="document-register-entry-number" {...field} />}
            </Field>
          </Col>
          <Col span={10}>
            <Field name="registeredOn" id="document-registered-on" label="Дата реєстрації">
              {(field) => (
                <DatePicker
                  id="document-registered-on"
                  value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
                  onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
                  onBlur={field.onBlur}
                  format="DD.MM.YYYY"
                  placeholder="Оберіть дату"
                  style={{ width: '100%' }}
                />
              )}
            </Field>
          </Col>
        </Row>
      </FormSection>
    </>
  );
}
