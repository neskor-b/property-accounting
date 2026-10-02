import { Card, Flex, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { InventorySummaryDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt, isInventoryKind, personTargets } from '../../model/template-field-kinds';
import { FieldKindButton } from './FieldKindButton';
import { InventoryPickButton } from './InventoryPickButton';
import { PersonPickButton } from './PersonPickButton';
import { TemplateValueInput } from './TemplateValueInput';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly onPickInventory: (item: InventorySummaryDto) => void;
  readonly onPickPerson: (fills: readonly { readonly index: number; readonly text: string }[]) => void;
};

export function GenerationFieldsCard({ control, fields, templateId, fieldKinds, fieldCases, onPickInventory, onPickPerson }: Props) {
  const id = useId();
  const hasInventoryField = fields.some((name) => isInventoryKind(fieldKindAt(fieldKinds, { list: null, name })));
  const personFields = personTargets({ names: fields, list: null, fieldKinds, fieldCases });

  return (
    <Card
      size="small"
      title="Поля"
      extra={
        <Flex align="center" gap="small">
          {personFields.length > 0 ? (
            <PersonPickButton label="Вибрати особу" targets={personFields} onPick={onPickPerson}>Вибрати особу</PersonPickButton>
          ) : null}
          {hasInventoryField ? (
            <InventoryPickButton label="Вибрати майно" onPick={onPickInventory}>Вибрати майно</InventoryPickButton>
          ) : null}
          <Typography.Text type="secondary">{fields.length}</Typography.Text>
        </Flex>
      }
      className={styles.card}
    >
      <div className={styles.fieldGrid}>
        {fields.map((name, index) => {
          const address = { list: null, name };
          const kind = fieldKindAt(fieldKinds, address);
          const grammaticalCase = fieldCaseAt(fieldCases, address);
          return (
            <Form.Item
              key={index}
              label={
                <Flex align="center" gap={2}>
                  {name}
                  <FieldKindButton templateId={templateId} address={address} kind={kind} attributeId={fieldAttributeIdAt(fieldKinds, address)} grammaticalCase={grammaticalCase} />
                </Flex>
              }
              htmlFor={`${id}-${index}`}
            >
              <Controller
                name={`fields.${index}.value`}
                control={control}
                render={({ field }) => <TemplateValueInput id={`${id}-${index}`} kind={kind} grammaticalCase={grammaticalCase} field={field} />}
              />
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
