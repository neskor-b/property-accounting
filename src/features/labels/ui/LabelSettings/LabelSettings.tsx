import { Checkbox } from 'antd';
import { formFieldFor } from '../../../../renderer/lib/components';
import { labelQrFields, labelQrFieldTitles } from '../../../../shared/labels/contract';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

/** What the QR code on each label carries. */
export function LabelSettings() {
  return (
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
  );
}
