import { Card, Flex, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { InventorySummaryDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldCaseAt, fieldKindAt, isInventoryKind } from '../../model/template-field-kinds';
import { FieldKindButton } from './FieldKindButton';
import { InventoryPickButton } from './InventoryPickButton';
import { TemplateValueInput } from './TemplateValueInput';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly onPickInventory: (item: InventorySummaryDto) => void;
};

export function GenerationFieldsCard({ control, fields, templateId, fieldKinds, fieldCases, onPickInventory }: Props) {
  const id = useId();
  const hasInventoryField = fields.some((name) => isInventoryKind(fieldKindAt(fieldKinds, { list: null, name })));

  return (
    <Card
      size="small"
      title="Поля"
      extra={
        <Flex align="center" gap="small">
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
                  <FieldKindButton templateId={templateId} address={address} kind={kind} grammaticalCase={grammaticalCase} />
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
