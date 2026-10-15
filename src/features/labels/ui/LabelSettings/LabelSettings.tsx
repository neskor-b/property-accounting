import { Checkbox, Col, Form, Radio, Row, Typography } from 'antd';
import { useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import {
  labelLayouts,
  labelQrFields,
  labelQrFieldTitles,
  labelsPerSheet,
  type LabelLayout,
} from '../../../../shared/labels/contract';
import { LabelSectionTitle } from '../LabelSectionTitle';
import type { LabelFormValues } from '../../model/label-form-schema';

const Field = formFieldFor<LabelFormValues>();

const layoutCopy: Readonly<Record<LabelLayout, { title: string; hint: string }>> = {
  SMALL: { title: 'Дрібна', hint: 'QR 24 мм. Найбільше етикеток на аркуші, для коротких кодів.' },
  STANDARD: { title: 'Стандартна', hint: 'QR 30 мм. Для повсякденного друку.' },
  LARGE: {
    title: 'Крупна',
    hint: 'QR 44 мм. Для багатьох реквізитів у QR або скану з відстані.',
  },
};

/** What the QR code carries and how big the strips are, side by side to keep the block short. */
export function LabelSettings() {
  const layout = useWatch<LabelFormValues, 'layout'>({ name: 'layout' });

  return (
    <Form layout="vertical" component={false}>
      <Row gutter={[40, 0]}>
        <Col xs={24} md={14}>
          <Field
            name="fields"
            id="label-fields"
            label={<LabelSectionTitle>Що кодувати</LabelSectionTitle>}
            spacing="none"
          >
            {(field) => (
              <div id="label-fields" role="group" aria-label="Що кодувати">
                <Checkbox.Group
                  value={field.value}
                  onChange={field.onChange}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    rowGap: 4,
                  }}
                  options={labelQrFields.map((value) => ({
                    value,
                    label: labelQrFieldTitles[value],
                  }))}
                />
              </div>
            )}
          </Field>
        </Col>
        <Col xs={24} md={10}>
          <Field
            name="layout"
            id="label-layout"
            label={<LabelSectionTitle>Розмір етикетки</LabelSectionTitle>}
            spacing="none"
          >
            {(field) => (
              <>
                <Radio.Group id="label-layout" {...field} optionType="button" buttonStyle="solid">
                  {labelLayouts.map((value) => (
                    <Radio.Button key={value} value={value}>
                      {layoutCopy[value].title}
                    </Radio.Button>
                  ))}
                </Radio.Group>
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  {labelsPerSheet(layout)} на аркуші. {layoutCopy[layout].hint}
                </Typography.Paragraph>
              </>
            )}
          </Field>
        </Col>
      </Row>
    </Form>
  );
}
