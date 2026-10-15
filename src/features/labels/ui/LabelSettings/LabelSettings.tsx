import { Checkbox, Radio, Select } from 'antd';
import { useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import { labelGrids, labelQrFields, labelQrFieldTitles } from '../../../../shared/labels/contract';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

const gridTexts = {
  '3x8': '3×8 — 24 на аркуші',
  '2x5': '2×5 — 10 на аркуші, крупніші',
  '4x12': '4×12 — 48 на аркуші, дрібні',
} as const;

/** The code type, what a QR code carries and the sheet grid. A barcode carries only the number. */
export function LabelSettings() {
  const codeKind = useWatch<LabelFormValues, 'codeKind'>({ name: 'codeKind' });
  return (
    <>
      <Field name="codeKind" id="label-code-kind" label="Тип коду">
        {(field) => (
          <Radio.Group id="label-code-kind" {...field}>
            <Radio value="QR">QR-код</Radio>
            <Radio value="BARCODE">Штрихкод (лише інвентарний номер)</Radio>
          </Radio.Group>
        )}
      </Field>
      <Field name="fields" id="label-fields" label="Що кодувати">
        {(field) => (
          <div id="label-fields" role="group" aria-label="Що кодувати">
            <Checkbox.Group
              disabled={codeKind === 'BARCODE'}
              value={field.value}
              onChange={field.onChange}
              options={labelQrFields.map((value) => ({ value, label: labelQrFieldTitles[value] }))}
            />
          </div>
        )}
      </Field>
      <Field name="grid" id="label-grid" label="Розмір сітки">
        {(field) => (
          <Select
            {...field}
            id="label-grid"
            style={{ width: 280 }}
            options={labelGrids.map((value) => ({ value, label: gridTexts[value] }))}
          />
        )}
      </Field>
    </>
  );
}
