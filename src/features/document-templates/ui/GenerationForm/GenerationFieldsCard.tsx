import { Card, Flex, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { InventorySummaryDto, ResponsiblePersonDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAllowsCaseChoice, fieldKindAt, isInventoryKind } from '../../model/template-field-kinds';
import { FieldCaseButton } from './FieldCaseButton';
import { FieldKindButton } from './FieldKindButton';
import { InventoryPickButton } from './InventoryPickButton';
import { TemplateValueInput } from './TemplateValueInput';
import type { FieldInflection } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly onPickInventory: (item: InventorySummaryDto) => void;
  readonly onApplyCase: (index: number, field: FieldInflection) => Promise<void>;
  readonly onPickPerson: (index: number, field: FieldInflection, person: ResponsiblePersonDto) => void;
};

export function GenerationFieldsCard({ control, fields, templateId, fieldKinds, fieldCases, onPickInventory, onApplyCase, onPickPerson }: Props) {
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
          const attributeId = fieldAttributeIdAt(fieldKinds, address);
          const inflection: FieldInflection = { kind, attributeId, grammaticalCase };
          return (
            <Form.Item
              key={index}
              label={
                <Flex align="center" gap={2}>
                  {name}
                  <FieldKindButton templateId={templateId} address={address} kind={kind} attributeId={attributeId} />
                  {fieldKindAllowsCaseChoice(kind) ? (
                    <FieldCaseButton
                      templateId={templateId}
                      address={address}
                      kind={kind}
                      grammaticalCase={grammaticalCase}
                      onApply={(next) => onApplyCase(index, { ...inflection, grammaticalCase: next })}
                    />
                  ) : null}
                </Flex>
              }
              htmlFor={`${id}-${index}`}
            >
              <Controller
                name={`fields.${index}.value`}
                control={control}
                render={({ field }) => (
                  <TemplateValueInput
                    id={`${id}-${index}`}
                    kind={kind}
                    pickLabel={`Вибрати особу для «${name}»`}
                    onPickPerson={(person) => onPickPerson(index, inflection, person)}
                    field={field}
                  />
                )}
              />
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
