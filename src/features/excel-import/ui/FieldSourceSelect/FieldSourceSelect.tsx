import { Flex, Input, Select } from 'antd';
import type { FieldSource } from '../../../../shared/excel-import/contract';

const unused = 'NONE';
const fixed = 'FIXED';

type FieldSourceSelectProps = {
  readonly id: string;
  readonly headers: readonly string[];
  readonly value: FieldSource;
  readonly onChange: (value: FieldSource) => void;
  /** Place and person may take one value for the whole file. */
  readonly allowFixed: boolean;
};

/**
 * One field's source: a column of the file, nothing, or — for place and person — one value for
 * the whole file typed here. Holds no state of its own: the mapping lives in the form.
 */
export function FieldSourceSelect({
  id,
  headers,
  value,
  onChange,
  allowFixed,
}: FieldSourceSelectProps) {
  const options = [
    { value: unused, label: '— не використовувати —' },
    ...headers.map((header, column) => ({
      value: String(column),
      label: `${column + 1}. ${header}`,
    })),
    ...(allowFixed ? [{ value: fixed, label: 'Одне значення на весь файл…' }] : []),
  ];
  const selected =
    value.kind === 'COLUMN' ? String(value.column) : value.kind === 'FIXED' ? fixed : unused;

  function choose(next: string): void {
    if (next === unused) onChange({ kind: 'NONE' });
    else if (next === fixed)
      onChange({ kind: 'FIXED', value: value.kind === 'FIXED' ? value.value : '' });
    else onChange({ kind: 'COLUMN', column: Number(next) });
  }

  return (
    <Flex gap={8}>
      <Select
        id={id}
        value={selected}
        options={options}
        onChange={choose}
        style={{ minWidth: 260 }}
      />
      {value.kind === 'FIXED' ? (
        <Input
          aria-label="Значення для всього файла"
          value={value.value}
          onChange={(event) => onChange({ kind: 'FIXED', value: event.target.value })}
          placeholder="Значення"
        />
      ) : null}
    </Flex>
  );
}
