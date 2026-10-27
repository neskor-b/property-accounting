import { Button, Flex, Radio, Table, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { useFormContext } from 'react-hook-form';
import {
  importFieldTitles,
  type CardEnrichmentAction,
  type CardEnrichmentConflict,
  type CardEnrichmentDecision,
  type CardEnrichmentProposal,
  type ImportPreviewDto,
} from '../../../../shared/excel-import/contract';
import {
  enrichmentDecisionsFor,
  withEnrichmentDecisions,
  type ImportFormValues,
} from '../../model/import-form';

function rowsText(rows: readonly number[]): string {
  return rows.length === 1 ? `рядок ${rows[0]}` : `рядки ${rows.join(', ')}`;
}

function describeConflict(conflict: CardEnrichmentConflict): string {
  switch (conflict.kind) {
    case 'DIFFERENT_VALUES':
      return `${importFieldTitles[conflict.field]}: рядки файла дають різні значення — ${conflict.values
        .map((offered) => `«${offered.value}» (${rowsText(offered.rows)})`)
        .join(', ')}`;
    case 'INVENTORY_NUMBER_TAKEN':
      return `Інвентарний номер «${conflict.inventoryNumber}» уже має або отримає інша картка: ${conflict.holders.join(', ')}`;
    case 'INACTIVE_REFERENCE':
      return `${importFieldTitles[conflict.field]}: «${conflict.name}» деактивовано (${rowsText(conflict.rows)})`;
  }
}

type CardEnrichmentReviewProps = { readonly review: ImportPreviewDto };

/**
 * The «Доповнення карток» block of the review: every registry card whose empty attributes the file
 * can fill, with the values and the file rows they come from, and one «Додати» / «Пропустити»
 * choice per card. Choices, single or for the whole block, only write decisions into the form
 * (with the fingerprint shown); the review is recomputed from them and nothing is written until
 * the import runs. A card with a conflict says why and can only be skipped. Renders nothing when
 * no card can be enriched.
 */
export function CardEnrichmentReview({ review }: CardEnrichmentReviewProps) {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const proposals = review.enrichments;
  if (proposals.length === 0) return null;

  const decide = (next: readonly CardEnrichmentDecision[]): void =>
    setValue('decisions', withEnrichmentDecisions(getValues('decisions'), next));
  const decideAll = (action: CardEnrichmentAction): void =>
    decide(enrichmentDecisionsFor(proposals, action));

  return (
    <Flex vertical gap={8}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          Доповнення карток ({proposals.length})
        </Typography.Title>
        <Flex gap={8}>
          <Button size="small" onClick={() => decideAll('ADD')}>
            Додати всі
          </Button>
          <Button size="small" onClick={() => decideAll('SKIP')}>
            Пропустити всі
          </Button>
        </Flex>
      </Flex>
      <Typography.Text type="secondary">
        Порожні реквізити карток з обліку, які може заповнити файл; заповнені реквізити не
        змінюються. «Додати всі» й «Пропустити всі» змінюють рішення для всіх карток блоку на всіх
        сторінках; записується лише після «Імпортувати». Посилання відкриває картку замість майстра,
        і незавершений імпорт доведеться почати спочатку.
      </Typography.Text>
      <Typography.Text strong>
        Буде доповнено карток: {review.totals.cardsEnriched} з {proposals.length}
      </Typography.Text>
      <Table<CardEnrichmentProposal>
        size="small"
        pagination={{ hideOnSinglePage: true }}
        scroll={{ y: 'calc(100vh - 380px)' }}
        rowKey="cardId"
        dataSource={[...proposals]}
        columns={[
          {
            title: 'Картка',
            width: '30%',
            render: (_, proposal) => (
              <Flex vertical>
                <Link to="/inventory/$inventoryId" params={{ inventoryId: proposal.cardId }}>
                  {proposal.nomenclatureNumber}
                </Link>
                <Typography.Text>{proposal.name}</Typography.Text>
                {proposal.inventoryNumber === null ? null : (
                  <Typography.Text type="secondary">
                    Інв. № {proposal.inventoryNumber}
                  </Typography.Text>
                )}
              </Flex>
            ),
          },
          {
            title: 'Що додати',
            render: (_, proposal) => (
              <Flex vertical gap={2}>
                {proposal.changes.map((change) => (
                  <Typography.Text key={change.field}>
                    {importFieldTitles[change.field]}: порожньо → «{change.to}»{' '}
                    <Typography.Text type="secondary">
                      ({rowsText(change.sourceRows)})
                    </Typography.Text>
                  </Typography.Text>
                ))}
                {proposal.conflicts.map((conflict, position) => (
                  <Typography.Text type="warning" key={`${conflict.kind}:${position}`}>
                    {describeConflict(conflict)}
                  </Typography.Text>
                ))}
              </Flex>
            ),
          },
          {
            title: 'Рішення',
            width: 200,
            render: (_, proposal) => (
              <Flex vertical gap={2}>
                <Radio.Group
                  aria-label={`Доповнення картки ${proposal.nomenclatureNumber}`}
                  value={proposal.effective}
                  options={[
                    { value: 'ADD', label: 'Додати', disabled: proposal.conflicts.length > 0 },
                    { value: 'SKIP', label: 'Пропустити' },
                  ]}
                  onChange={(event) =>
                    decide([
                      {
                        cardId: proposal.cardId,
                        action: event.target.value as CardEnrichmentAction,
                        fingerprint: proposal.fingerprint,
                      },
                    ])
                  }
                />
                {proposal.conflicts.length > 0 ? (
                  <Typography.Text type="secondary">
                    Лише пропустити або виправити файл і перечитати його
                  </Typography.Text>
                ) : null}
              </Flex>
            ),
          },
        ]}
      />
    </Flex>
  );
}
