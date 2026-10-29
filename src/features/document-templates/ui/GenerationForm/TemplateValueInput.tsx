import { CalendarOutlined } from '@ant-design/icons';
import { AutoComplete, Button, Calendar, Flex, Input, Popover } from 'antd';
import { useState } from 'react';
import type { ControllerRenderProps } from 'react-hook-form';
import type { ReferenceKind } from '../../../../shared/references/contract';
import type { TemplateFieldKind } from '../../../../shared/document-templates/contract';
import { useReferenceOptions } from '../../../references';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { formatPrintDate, referenceKindOf } from '../../model/template-field-kinds';

type FormValuePath =
  `fields.${number}.value` | `lists.${number}.rows.${number}.cells.${number}.value`;

type Props = {
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly kind: TemplateFieldKind;
  readonly variant?: 'outlined' | 'filled';
  readonly field: ControllerRenderProps<GenerationFormValues, FormValuePath>;
  readonly validation?: { readonly message: string; readonly descriptionId: string };
  readonly onFocus?: () => void;
};

type InputProps = Omit<Props, 'kind'>;

const autoSize = { minRows: 1, maxRows: 6 } as const;

/** Displays one RHF-owned value and its optional accessible calculation error. */
export function TemplateValueInput({ kind, ...props }: Props) {
  const referenceKind = referenceKindOf(kind);
  if (referenceKind !== null)
    return <ReferenceValueInput referenceKind={referenceKind} {...props} />;
  if (kind === 'DATE') return <DateValueInput {...props} />;
  return <PlainValueInput {...props} />;
}

function PlainValueInput({ id, ariaLabel, variant, field, validation, onFocus }: InputProps) {
  return (
    <Input.TextArea
      id={id}
      aria-label={ariaLabel}
      variant={variant}
      status={validation ? 'error' : undefined}
      aria-invalid={validation ? true : undefined}
      aria-describedby={validation?.descriptionId}
      onFocus={onFocus}
      autoSize={autoSize}
      {...field}
    />
  );
}

// The catalog only suggests: a typed value outside it is accepted, because the value stays plain text.
function ReferenceValueInput({
  referenceKind,
  id,
  ariaLabel,
  variant,
  field,
}: InputProps & { readonly referenceKind: ReferenceKind }) {
  const references = useReferenceOptions(referenceKind);
  const options = (references.data ?? [])
    .filter((reference) => reference.isActive)
    .map((reference) => ({ value: reference.name }));

  return (
    <AutoComplete
      id={id}
      options={options}
      // The whole field, ref included, so the form can move focus here as to any other value.
      {...field}
      filterOption={(input, option) =>
        option?.value.toLowerCase().includes(input.toLowerCase()) ?? false
      }
      style={{ width: '100%' }}
    >
      <Input.TextArea aria-label={ariaLabel} variant={variant} autoSize={autoSize} />
    </AutoComplete>
  );
}

function DateValueInput({ id, ariaLabel, variant, field }: InputProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);

  return (
    <Flex gap={4} align="flex-start">
      <Input.TextArea
        id={id}
        aria-label={ariaLabel}
        variant={variant}
        autoSize={autoSize}
        {...field}
      />
      <Popover
        trigger="click"
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        content={
          <div style={{ width: 280 }}>
            <Calendar
              fullscreen={false}
              onSelect={(date, { source }) => {
                if (source !== 'date') return;
                field.onChange(formatPrintDate(date.toDate()));
                setCalendarOpen(false);
              }}
            />
          </div>
        }
      >
        <Button icon={<CalendarOutlined aria-hidden="true" />} aria-label="Вибрати дату" />
      </Popover>
    </Flex>
  );
}
