import { Flex, Form } from 'antd';
import { DocumentTypeMovementSwitch } from '../DocumentTypeMovementSwitch';
import { DocumentTypeNameForm } from '../DocumentTypeNameForm';
import { DocumentTypeRequirementsForm } from '../DocumentTypeRequirementsForm';
import { DocumentTypeStatusRoute } from '../DocumentTypeStatusRoute';

/**
 * The sections of the document type card form, read from the surrounding `FormProvider`. Renders
 * no buttons: the page header saves and discards; Enter in a field calls `onSubmit`.
 */
export function DocumentTypeCardForm({ onSubmit }: { readonly onSubmit: () => void }) {
  return (
    <Form layout="vertical" onFinish={onSubmit}>
      <Flex vertical gap="large">
        <DocumentTypeNameForm />
        <DocumentTypeMovementSwitch />
        <DocumentTypeRequirementsForm />
        <DocumentTypeStatusRoute />
      </Flex>
    </Form>
  );
}
