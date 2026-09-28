import { Alert, Button, Select, Space } from 'antd';
import type { TemplateLayoutRequest } from '../../../../shared/schemas';
import type { SelectionAddressResult } from '../../model/selection-address';

const explanations = {
  MULTIPLE_PARAGRAPHS: 'Виділіть текст у межах одного абзацу.',
  OVERLAPS_MARK: 'Виділення перетинає наявну розмітку. Оберіть вільний фрагмент.',
  EMPTY: 'Виділіть фрагмент тексту.',
} as const;

export function SelectionToolbar({ result, fields, onCreate, onAdd }: {
  readonly result: SelectionAddressResult | null;
  readonly fields: TemplateLayoutRequest['fields'];
  readonly onCreate: () => void;
  readonly onAdd: (key: string) => void;
}) {
  if (!result) return null;
  if (!result.ok) return <Alert type="warning" showIcon title={explanations[result.reason]} />;
  return (
    <Space wrap aria-label="Дії з виділенням">
      <Button type="primary" onClick={onCreate}>Зробити полем</Button>
      <Select
        aria-label="Додати виділення до поля"
        placeholder="Додати до поля…"
        value={null}
        onChange={onAdd}
        options={fields.map((field) => ({ value: field.key, label: field.label }))}
        style={{ minWidth: 200 }}
      />
    </Space>
  );
}
