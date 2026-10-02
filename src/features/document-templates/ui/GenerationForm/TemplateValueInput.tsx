import { CalendarOutlined } from '@ant-design/icons';
import { App as AntdApp, AutoComplete, Button, Calendar, Flex, Input, Popover } from 'antd';
import { useState } from 'react';
import type { ControllerRenderProps } from 'react-hook-form';
import type { GrammaticalCase, ReferenceKind, TemplateFieldKind } from '../../../../shared/schemas';
import { useReferenceOptions } from '../../../references';
import { useResponsiblePeopleQuery } from '../../../responsible-people';
import { useInflectMutation } from '../../api/document-template-api';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { formatPrintDate, inflectionWarningMessage, referenceKindOf } from '../../model/template-field-kinds';
import { InflectTextButton } from './InflectTextButton';

type FormValuePath =
  | `fields.${number}.value`
  | `lists.${number}.rows.${number}.cells.${number}.value`;

type Props = {
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly kind: TemplateFieldKind;
  readonly grammaticalCase: GrammaticalCase;
  readonly variant?: 'outlined' | 'filled';
  readonly field: ControllerRenderProps<GenerationFormValues, FormValuePath>;
};

type InputProps = Omit<Props, 'kind' | 'grammaticalCase'>;

const autoSize = { minRows: 1, maxRows: 6 } as const;

export function TemplateValueInput({ kind, grammaticalCase, ...props }: Props) {
  if (kind === 'RESPONSIBLE_PERSON') return <PersonValueInput grammaticalCase={grammaticalCase} {...props} />;
  const referenceKind = referenceKindOf(kind);
  if (referenceKind !== null) return <ReferenceValueInput referenceKind={referenceKind} {...props} />;
  if (kind === 'DATE') return <DateValueInput {...props} />;
  if (kind === 'TEXT') return <TextValueInput {...props} />;
  return <PlainValueInput {...props} />;
}

function PlainValueInput({ id, ariaLabel, variant, field }: InputProps) {
  return <Input.TextArea id={id} aria-label={ariaLabel} variant={variant} autoSize={autoSize} {...field} />;
}

// Only a plain-text field can be put into a case: person and catalog fields take theirs from the picked record.
function TextValueInput(props: InputProps) {
  return (
    <Flex gap={4} align="flex-start">
      <PlainValueInput {...props} />
      <InflectTextButton value={props.field.value} onInflected={props.field.onChange} />
    </Flex>
  );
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
      filterOption={suggestionFilter}
      style={{ width: '100%' }}
    >
      <Input.TextArea aria-label={ariaLabel} variant={variant} autoSize={autoSize} />
    </AutoComplete>
  );
}

// Only a picked suggestion is inflected: text typed by hand is the user's own and stays as written.
function PersonValueInput({ grammaticalCase, id, ariaLabel, variant, field }: InputProps & { readonly grammaticalCase: GrammaticalCase }) {
  const { message } = AntdApp.useApp();
  const inflect = useInflectMutation();
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const options = (people.data ?? []).map((person) => ({ value: person.name }));

  async function insertPickedPerson(name: string): Promise<void> {
    if (grammaticalCase === 'NOMINATIVE') return;
    const person = people.data?.find((candidate) => candidate.name === name);
    try {
      const [inflected] = await inflect.mutateAsync([{ text: name, grammaticalCase, as: 'PERSON_NAME', gender: person?.gender ?? null }]);
      field.onChange(inflected.text);
      const warning = inflectionWarningMessage({ warning: inflected.warning, text: name });
      if (warning !== null) void message.warning(warning);
    } catch {
      field.onChange(name);
      void message.error('Не вдалося відмінити значення');
    }
  }

  return (
    <AutoComplete
      id={id}
      options={options}
      value={field.value}
      onChange={field.onChange}
      onSelect={(name) => void insertPickedPerson(name)}
      onBlur={field.onBlur}
      filterOption={suggestionFilter}
      style={{ width: '100%' }}
    >
      <Input.TextArea aria-label={ariaLabel} variant={variant} autoSize={autoSize} />
    </AutoComplete>
  );
}

const suggestionFilter = (input: string, option?: { value: string }) =>
  option?.value.toLowerCase().includes(input.toLowerCase()) ?? false;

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
