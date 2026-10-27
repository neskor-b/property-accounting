import { Alert, Collapse, Flex, Table, Tag, Typography } from 'antd';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import type { ReconcileLine, ReconcileResult } from '../../../../shared/excel-import/contract';
import { reconcileStatusCopy } from '../../lib/excel-import-copy';

const signed = (quantityMilli: number): string =>
  `${quantityMilli > 0 ? '+' : ''}${formatQuantityNumber(quantityMilli)}`;

const unreadableCopy = {
  MISSING_IDENTITY: 'немає ні номерів, ні найменування',
  MISSING_QUANTITY: 'немає кількості',
  INVALID_QUANTITY: 'кількість не є числом',
} as const;

/**
 * The outcome of a reconciliation: totals per unit, counters, the table of differences and the
 * lists the file raises on the side (repeats, cards the file never mentions, unreadable rows).
 * The same view serves the standalone tool and the import's second step.
 */
export function ReconcileResultView({ result }: { readonly result: ReconcileResult }) {
  const { counts } = result;
  return (
    <Flex vertical gap={16}>
      {result.totals.map((total) => (
        <Alert
          key={total.unit}
          type={total.differenceMilli === 0 ? 'success' : 'warning'}
          showIcon
          title={`У файлі ${formatQuantityNumber(total.fileQuantityMilli)} ${total.unit}, в обліку ${formatQuantityNumber(total.systemQuantityMilli)} ${total.unit}. Різниця ${signed(total.differenceMilli)} ${total.unit}`}
        />
      ))}
      <Flex gap={8} wrap>
        <Tag color="green">Збігається: {counts.matched}</Tag>
        <Tag color="blue">У файлі більше: {counts.fileMore}</Tag>
        <Tag color="gold">В обліку більше: {counts.systemMore}</Tag>
        <Tag color="red">Лише у файлі: {counts.onlyInFile}</Tag>
        {counts.ambiguous > 0 ? <Tag color="orange">Неоднозначно: {counts.ambiguous}</Tag> : null}
        {counts.archived > 0 ? <Tag>Архівних: {counts.archived}</Tag> : null}
        {counts.conflicts > 0 ? <Tag color="red">Номери суперечать: {counts.conflicts}</Tag> : null}
        {counts.numberCellLookalikes > 0 ? (
          <Tag color="volcano">Номер збережено числом: {counts.numberCellLookalikes}</Tag>
        ) : null}
        {counts.duplicatedInFile > 0 ? (
          <Tag>Повторюється у файлі: {counts.duplicatedInFile}</Tag>
        ) : null}
      </Flex>

      <Table<ReconcileLine>
        size="small"
        pagination={{ hideOnSinglePage: false }}
        scroll={{ y: 'calc(100vh - 380px)' }}
        rowKey={(line, index) =>
          `${line.nomenclatureNumber}|${line.holder?.location ?? ''}|${index}`
        }
        dataSource={[...result.lines]}
        columns={[
          {
            title: 'Статус',
            render: (_, line) => {
              const copy = reconcileStatusCopy[line.status];
              return <Tag color={copy.color}>{copy.label}</Tag>;
            },
          },
          {
            title: 'Номер',
            render: (_, line) => (line.nomenclatureNumber === '' ? '—' : line.nomenclatureNumber),
          },
          {
            title: 'Інв. номер',
            render: (_, line) => (line.inventoryNumber === '' ? '—' : line.inventoryNumber),
          },
          {
            title: 'Найменування',
            render: (_, line) => (
              <Flex vertical>
                <span>{line.name}</span>
                {line.nameDiffers ? (
                  <Typography.Text type="warning">назва у файлі інша</Typography.Text>
                ) : null}
                {line.similar.length > 0 ? (
                  <Typography.Text type="secondary">
                    схоже на картку {line.similar.join(', ')}
                  </Typography.Text>
                ) : null}
                {line.candidates.length > 0 ? (
                  <Typography.Text type="secondary">
                    підходять картки {line.candidates.join(', ')}
                  </Typography.Text>
                ) : null}
              </Flex>
            ),
          },
          {
            title: 'Тримач',
            render: (_, line) =>
              line.holder === null
                ? ''
                : [line.holder.location, line.holder.person].filter(Boolean).join(' · '),
          },
          {
            title: 'У файлі',
            align: 'right',
            render: (_, line) => formatQuantityNumber(line.fileQuantityMilli),
          },
          {
            title: 'В обліку',
            align: 'right',
            render: (_, line) => formatQuantityNumber(line.systemQuantityMilli),
          },
          { title: 'Різниця', align: 'right', render: (_, line) => signed(line.differenceMilli) },
          { title: 'Рядки файла', render: (_, line) => line.rows.join(', ') },
        ]}
      />

      <Collapse
        items={[
          ...(result.duplicates.length > 0
            ? [
                {
                  key: 'duplicates',
                  label: `Повторюється у файлі (${result.duplicates.length})`,
                  children: result.duplicates.map((duplicate) => (
                    <div key={duplicate.label}>
                      {duplicate.label}: рядки {duplicate.rows.join(', ')}
                    </div>
                  )),
                },
              ]
            : []),
          ...(result.registryOnly.length > 0
            ? [
                {
                  key: 'registry-only',
                  label: `Є в обліку, немає у файлі (${result.registryOnly.length})`,
                  children: (
                    <>
                      <Typography.Paragraph type="secondary">
                        Файл може бути неповною відомістю, тому це не помилка.
                      </Typography.Paragraph>
                      {result.registryOnly.map((card) => (
                        <div key={card.nomenclatureNumber}>
                          {card.nomenclatureNumber} · {card.name}:{' '}
                          {formatQuantityNumber(card.quantityMilli)} {card.unit}
                        </div>
                      ))}
                    </>
                  ),
                },
              ]
            : []),
          ...(result.unreadable.length > 0
            ? [
                {
                  key: 'unreadable',
                  label: `Рядки, які не вдалося прочитати (${result.unreadable.length})`,
                  children: result.unreadable.map((row) => (
                    <div key={row.row}>
                      Рядок {row.row} ({row.label}): {unreadableCopy[row.reason]}
                    </div>
                  )),
                },
              ]
            : []),
        ]}
      />
    </Flex>
  );
}
