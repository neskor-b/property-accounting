import { Form } from 'antd';
import type { ReactElement, ReactNode } from 'react';
import {
  useController,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';

type FormFieldProps<Values extends FieldValues, Name extends FieldPath<Values>> = {
  readonly name: Name;
  /** The label's `htmlFor`; the caller puts the same id on the control it renders. */
  readonly id: string;
  readonly label?: ReactNode;
  /** The visual required mark only; the form's schema stays the rule. */
  readonly required?: boolean;
  /** A screen rule's message, shown only when the schema reports nothing for this field. */
  readonly extraError?: string;
  /** `'none'` removes the item's bottom margin. */
  readonly spacing?: 'default' | 'none';
  readonly className?: string;
  readonly children: (field: ControllerRenderProps<Values, Name>) => ReactNode;
};

/**
 * One labelled field of the form in the surrounding `FormProvider`: binds `name` through
 * `useController` and shows that field's validation error under the control. Must be rendered
 * inside a `FormProvider`. Ant Design's `Form.Item` supplies layout only, never validation.
 */
export function FormField<Values extends FieldValues, Name extends FieldPath<Values>>({
  name,
  id,
  label,
  required,
  extraError,
  spacing = 'default',
  className,
  children,
}: FormFieldProps<Values, Name>): ReactElement {
  const { field, fieldState } = useController<Values, Name>({ name });
  const error = fieldState.error?.message ?? extraError;

  return (
    <Form.Item
      label={label}
      htmlFor={id}
      required={required}
      validateStatus={error ? 'error' : ''}
      help={error}
      className={className}
      style={spacing === 'none' ? { marginBottom: 0 } : undefined}
    >
      {children(field)}
    </Form.Item>
  );
}

/**
 * Binds `FormField` to one form's values so `name` autocompletes:
 * `const Field = formFieldFor<InventoryCreateFormInput>();` at module level. The type is a claim
 * about the surrounding `FormProvider`, which the compiler cannot check.
 */
export function formFieldFor<Values extends FieldValues>(): <Name extends FieldPath<Values>>(
  props: FormFieldProps<Values, Name>,
) => ReactElement {
  return FormField;
}
