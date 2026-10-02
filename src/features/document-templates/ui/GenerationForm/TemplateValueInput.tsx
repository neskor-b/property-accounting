import { CalendarOutlined } from '@ant-design/icons';
import { AutoComplete, Button, Calendar, Flex, Input, Popover } from 'antd';
import { useState } from 'react';
import type { ControllerRenderProps } from 'react-hook-form';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import type { ReferenceKind, TemplateFieldKind } from '../../../../shared/schemas';
import { useReferenceOptions } from '../../../references';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { formatPrintDate, referenceKindOf } from '../../model/template-field-kinds';
import { PersonPickButton } from './PersonPickButton';

type FormValuePath =
  | `fields.${number}.value`
  | `lists.${number}.rows.${number}.cells.${number}.value`;

type Props = {
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly kind: TemplateFieldKind;
  // The person field's own picker: it fills this input alone.
  readonly pickLabel: string;
  readonly onPickPerson: (person: ResponsiblePersonDto) => void;
  readonly variant?: 'outlined' | 'filled';
  readonly field: ControllerRenderProps<GenerationFormValues, FormValuePath>;
};

type InputProps = Omit<Props, 'kind' | 'pickLabel' | 'onPickPerson'>;

const autoSize = { minRows: 1, maxRows: 6 } as const;

export function TemplateValueInput({ kind, pickLabel, onPickPerson, ...props }: Props) {
  const referenceKind = referenceKindOf(kind);
  if (referenceKind !== null) return <ReferenceValueInput referenceKind={referenceKind} {...props} />;
  if (kind === 'DATE') return <DateValueInput {...props} />;
  if (kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE') {
    return (
      <Flex gap={4} align="flex-start">
        <PlainValueInput {...props} />
        <PersonPickButton label={pickLabel} onPick={onPickPerson} />
      </Flex>
    );
  }
  return <PlainValueInput {...props} />;
}

function PlainValueInput({ id, ariaLabel, variant, field }: InputProps) {
  return <Input.TextArea id={id} aria-label={ariaLabel} variant={variant} autoSize={autoSize} {...field} />;
}

// The catalog only suggests: a typed value outside it is accepted, because the value stays plain text.
function ReferenceValueInput({ referenceKind, id, ariaLabel, variant, field }: InputProps & { readonly referenceKind: ReferenceKind }) {
  const references = useReferenceOptions(referenceKind);
  const options = (references.data ?? [])
    .filter((reference) => reference.isActive)
    .map((reference) => ({ value: reference.name }));

  return (
    <AutoComplete
      id={id}
      options={options}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      filterOption={(input, option) => option?.value.toLowerCase().includes(input.toLowerCase()) ?? false}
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
      <Input.TextArea id={id} aria-label={ariaLabel} variant={variant} autoSize={autoSize} {...field} />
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
