import { CalendarOutlined } from '@ant-design/icons';
import { App as AntdApp, AutoComplete, Button, Calendar, Flex, Input, Popover } from 'antd';
import { useState } from 'react';
import type { ControllerRenderProps } from 'react-hook-form';
import type { GrammaticalCase, ReferenceKind, TemplateFieldKind } from '../../../../shared/schemas';
import { useReferenceOptions } from '../../../references';
import { useInflectMutation } from '../../api/document-template-api';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { formatPrintDate, referenceKindOf } from '../../model/template-field-kinds';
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
  const referenceKind = referenceKindOf(kind);
  if (referenceKind !== null) return <ReferenceValueInput referenceKind={referenceKind} grammaticalCase={grammaticalCase} {...props} />;
  if (kind === 'DATE') return <DateValueInput {...props} />;
  return <TextValueInput {...props} />;
}

function TextValueInput({ id, ariaLabel, variant, field }: InputProps) {
  return (
    <Flex gap={4} align="flex-start">
      <Input.TextArea id={id} aria-label={ariaLabel} variant={variant} autoSize={autoSize} {...field} />
      <InflectTextButton value={field.value} onInflected={field.onChange} />
    </Flex>
  );
}

// The catalog only suggests: a typed value outside it is accepted, because the value stays plain text.
function ReferenceValueInput({ referenceKind, grammaticalCase, id, ariaLabel, variant, field }: InputProps & {
  readonly referenceKind: ReferenceKind;
  readonly grammaticalCase: GrammaticalCase;
}) {
  const { message } = AntdApp.useApp();
  const inflect = useInflectMutation();
  const references = useReferenceOptions(referenceKind);
  const options = (references.data ?? [])
    .filter((reference) => reference.isActive)
    .map((reference) => ({ value: reference.name }));

  // Only a picked suggestion is inflected: text typed by hand is the user's own and stays as written.
  async function inflectPickedName(name: string): Promise<void> {
    if (referenceKind !== 'RESPONSIBLE_PERSON' || grammaticalCase === 'NOMINATIVE') return;
    try {
      const [inflected] = await inflect.mutateAsync([{ text: name, grammaticalCase, as: 'PERSON_NAME', gender: null }]);
      field.onChange(inflected.text);
      if (inflected.warning === 'GENDER_UNKNOWN') {
        void message.warning(`Не вдалося визначити рід для «${name}» — перевірте відмінок або вкажіть стать у картці особи`);
      } else if (inflected.warning === 'NAME_NOT_RECOGNIZED') {
        void message.warning(`Не вдалося розпізнати ПІБ «${name}» — вставлено без змін`);
      }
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
      onSelect={(name) => void inflectPickedName(name)}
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
