import { Alert, Button, Flex, InputNumber, Select, Table, Typography } from 'antd';
import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import {
  fixedValueFields,
  importFields,
  importFieldTitles,
  missingMappings,
  type ImportField,
  type ImportMode,
} from '../../../../shared/excel-import/contract';
import type { ImportFormValues } from '../../model/import-form';
import type { StatementSource } from '../../model/useStatementSource';
import { FieldSourceSelect } from '../FieldSourceSelect';

/** Width of one sheet column in the preview; past what fits, the preview scrolls sideways. */
const previewColumnWidth = 160;

const Field = formFieldFor<ImportFormValues>();

/** Fields each tool asks for; the rest are hidden, so a reconciliation never shows price or book. */
const fieldsOf: Readonly<Record<ImportMode, readonly ImportField[]>> = {
  RECONCILE: [
    'NOMENCLATURE_NUMBER',
    'INVENTORY_NUMBER',
    'NAME',
    'QUANTITY',
    'UNIT',
    'PRICE',
    'LOCATION',
    'PERSON',
  ],
  IMPORT: importFields,
};

const requiredOf: Readonly<Record<ImportMode, readonly ImportField[]>> = {
  RECONCILE: ['QUANTITY'],
  IMPORT: ['NAME', 'UNIT', 'PRICE', 'QUANTITY', 'LOCATION'],
};

type SourceStepProps = {
  readonly mode: ImportMode;
  readonly source: StatementSource;
};

/**
 * The step both tools share: choose a file, its sheet and heading row, and bind the file's columns
 * to the fields the tool needs. The guess comes from the headings; every choice stays editable.
 */
export function SourceStep({ mode, source }: SourceStepProps) {
  const { file, isOpening, chooseFile, changeSheet, changeHeaderRow, reread } = source;
  const mapping = useWatch<ImportFormValues, 'mapping'>({ name: 'mapping' });
  const gaps = missingMappings(mapping, mode);
  // Typing is local; only blur or Enter commits, because every commit re-reads the file.
  const [headerRowDraft, setHeaderRowDraft] = useState<number | null>(null);

  async function commitHeaderRow(committed: number): Promise<void> {
    if (headerRowDraft === null) return;
    const draft = headerRowDraft;
    setHeaderRowDraft(null);
    if (draft !== committed) await changeHeaderRow(draft);
  }

  return (
    <Flex vertical gap={16}>
      <Flex gap={12} align="center" wrap>
        <Button type="primary" loading={isOpening} onClick={() => void chooseFile()}>
          {file === undefined ? 'Обрати файл…' : 'Обрати інший файл…'}
        </Button>
        {file === undefined ? (
          <Typography.Text type="secondary">
            Файл Excel (.xlsx) із плоскою таблицею: один рядок заголовків, далі дані.
          </Typography.Text>
        ) : (
          <>
            <Typography.Text strong>{file.fileName}</Typography.Text>
            <Button onClick={() => void reread()}>Перечитати файл</Button>
          </>
        )}
      </Flex>

      {file === undefined ? null : (
        <>
          <Flex gap={16} wrap>
            <Field name="sheet" id="excel-sheet" label="Аркуш" spacing="none">
              {(field) => (
                <Select
                  id="excel-sheet"
                  value={field.value}
                  options={file.sheets.map((sheet) => ({
                    value: sheet.name,
                    label: `${sheet.name} (рядків: ${sheet.rowCount})`,
                  }))}
                  onChange={(sheet) => void changeSheet(sheet)}
                  style={{ minWidth: 240 }}
                />
              )}
            </Field>
            <Field name="headerRow" id="excel-header-row" label="Рядок заголовків" spacing="none">
              {(field) => (
                <InputNumber
                  id="excel-header-row"
                  min={1}
                  max={15}
                  precision={0}
                  value={headerRowDraft ?? field.value}
                  onChange={(value) => setHeaderRowDraft(value)}
                  onBlur={() => void commitHeaderRow(field.value)}
                  onPressEnter={() => void commitHeaderRow(field.value)}
                />
              )}
            </Field>
          </Flex>

          <Table
            size="small"
            pagination={false}
            // A wide sheet scrolls sideways instead of squeezing every column to a sliver; the
            // table still fills the card when the sheet is narrow.
            scroll={{ x: file.headers.length * previewColumnWidth }}
            rowKey={(_, index) => String(index)}
            columns={file.headers.map((header, column) => ({
              title: `${column + 1}. ${header}`,
              dataIndex: column,
              width: previewColumnWidth,
              ellipsis: { showTitle: true },
            }))}
            dataSource={file.sampleRows.map((row) => ({ ...row }))}
          />

          {gaps.length > 0 ? (
            <Alert
              type="info"
              showIcon
              title="Співставте обов’язкові колонки"
              description={gaps
                .map((gap) =>
                  gap === 'IDENTITY'
                    ? 'номенклатурний чи інвентарний номер або найменування'
                    : importFieldTitles[gap],
                )
                .join(', ')}
            />
          ) : null}

          <Flex vertical gap={4}>
            {fieldsOf[mode].map((field) => (
              <Field
                key={field}
                name={`mapping.${field}`}
                id={`excel-mapping-${field}`}
                label={importFieldTitles[field]}
                required={requiredOf[mode].includes(field)}
                spacing="none"
              >
                {(controller) => (
                  <FieldSourceSelect
                    id={`excel-mapping-${field}`}
                    headers={file.headers}
                    value={controller.value}
                    onChange={controller.onChange}
                    allowFixed={fixedValueFields.includes(field)}
                  />
                )}
              </Field>
            ))}
          </Flex>
        </>
      )}
    </Flex>
  );
}
