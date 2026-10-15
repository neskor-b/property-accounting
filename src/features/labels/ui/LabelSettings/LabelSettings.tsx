import { Checkbox, Select } from 'antd';
import { formFieldFor } from '../../../../renderer/lib/components';
import {
  labelLayouts,
  labelQrFields,
  labelQrFieldTitles,
  labelsPerSheet,
  type LabelLayout,
} from '../../../../shared/labels/contract';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

const layoutTitles: Readonly<Record<LabelLayout, string>> = {
  SMALL: 'Дрібна — QR 24 мм',
  STANDARD: 'Стандартна — QR 30 мм',
  LARGE: 'Крупна — QR 44 мм',
};

/** What the QR code carries and how big the strips are. */
export function LabelSettings() {
  return (
    <>
      <Field name="fields" id="label-fields" label="Що кодувати">
        {(field) => (
          <div id="label-fields" role="group" aria-label="Що кодувати">
            <Checkbox.Group
              value={field.value}
              onChange={field.onChange}
              options={labelQrFields.map((value) => ({ value, label: labelQrFieldTitles[value] }))}
            />
          </div>
        )}
      </Field>
      <Field name="layout" id="label-layout" label="Розмір етикетки">
        {(field) => (
          <Select
            {...field}
            id="label-layout"
            style={{ width: 280 }}
            options={labelLayouts.map((value) => ({
              value,
              label: `${layoutTitles[value]} (${labelsPerSheet(value)} на аркуші)`,
            }))}
          />
        )}
      </Field>
    </>
  );
}
