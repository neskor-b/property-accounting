import { Checkbox, InputNumber, Select } from 'antd';
import { useFormContext, useWatch } from 'react-hook-form';
import { formFieldFor, InfoHint } from '../../../../renderer/lib/components';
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

/** What the QR code carries, how big the strips are and where on the first sheet printing starts. */
export function LabelSettings() {
  const { setValue, getValues } = useFormContext<LabelFormValues>();
  const layout = useWatch<LabelFormValues, 'layout'>({ name: 'layout' });
  const capacity = labelsPerSheet(layout);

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
            onChange={(value: LabelLayout) => {
              field.onChange(value);
              if (getValues('startCell') > labelsPerSheet(value)) setValue('startCell', 1);
            }}
          />
        )}
      </Field>
      <Field
        name="startCell"
        id="label-start-cell"
        label={
          <>
            Почати з клітинки №{' '}
            <InfoHint text="Номер клітинки на першому аркуші, з якої почнеться друк. Якщо аркуш уже частково використано, вкажіть першу вільну клітинку: заповнені місця залишаться порожніми, а лінії різання не пройдуть над уже використаними рядками. Клітинки рахуються зліва направо, зверху вниз." />
          </>
        }
      >
        {(field) => (
          <InputNumber
            id="label-start-cell"
            min={1}
            max={capacity}
            precision={0}
            value={field.value}
            onChange={(value) => field.onChange(value ?? 0)}
            onBlur={field.onBlur}
            addonAfter={`із ${capacity}`}
          />
        )}
      </Field>
    </>
  );
}
