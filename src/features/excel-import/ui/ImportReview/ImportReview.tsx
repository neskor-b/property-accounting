import { Alert, Button, Descriptions, Flex, Select, Table, Typography } from 'antd';
import { useFormContext } from 'react-hook-form';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import type {
  ImportPreviewDto,
  ReferenceProblem,
  RowProblem,
  RowProblemKind,
} from '../../../../shared/excel-import/contract';
import { problemCopy, referenceFieldCopy, referenceSkipCopy } from '../../lib/excel-import-copy';
import {
  hasRejectedDecisions,
  withReferenceDecision,
  withRowDecision,
  type ImportFormValues,
} from '../../model/import-form';
import { CardEnrichmentReview } from '../CardEnrichmentReview';
import { ProblemActions } from '../ProblemActions';

const problemOrder = Object.keys(problemCopy) as RowProblemKind[];

function describe(problem: RowProblem): string {
  switch (problem.kind) {
    case 'MISSING_VALUE':
      return 'Не заповнено поле у файлі';
    case 'INVALID_NUMBER':
      return problem.failures.map((failure) => `«${failure.text}»`).join(', ');
    case 'EXISTING_CARD':
      return [
        `У файлі ${formatQuantityNumber(problem.fileQuantityMilli)}, в обліку ${formatQuantityNumber(problem.registryQuantityMilli)}`,
        problem.setToFileBlocked
          ? `приведення неможливе: частки в експлуатації списують вручну (на зберіганні ${formatQuantityNumber(problem.storageQuantityMilli)})`
          : problem.setToFileDeltaMilli === 0
            ? 'кількості однакові'
            : problem.setToFileDeltaMilli > 0
              ? `буде оприбутковано ${formatQuantityNumber(problem.setToFileDeltaMilli)}`
              : `буде списано ${formatQuantityNumber(-problem.setToFileDeltaMilli)}`,
        problem.detailsDiffer === null
          ? ''
          : `реквізити відрізняються: у файлі «${problem.detailsDiffer.file.name}», в обліку «${problem.detailsDiffer.registry.name}» (береться з обліку)`,
        problem.rows.length > 1 ? `рядки ${problem.rows.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('; ');
    case 'CONFLICTS_WITH_EARLIER_ROW':
      return `Номер ${problem.nomenclatureNumber || problem.label}: перший рядок ${problem.earlierRow} має «${problem.earlier.name}», цей — «${problem.file.name}»`;
    case 'POSSIBLE_DUPLICATE':
      return `Схоже на картки: ${problem.candidates.join(', ')}`;
    case 'AMBIGUOUS_CARD':
      return `Підходять: ${problem.candidates.join(', ')}`;
    case 'ARCHIVED_CARD':
      return `Картка ${problem.nomenclatureNumber} в архіві`;
    case 'NUMBER_CELL_LOOKALIKE':
      return `У файлі ${problem.fileNumber}, в обліку ${problem.lookalikes.join(', ')}`;
    case 'IDENTITY_CONFLICT':
      return `Номенклатурний «${problem.nomenclatureNumber || '—'}», інвентарний «${problem.inventoryNumber}»: картки ${problem.candidates.join(', ')}`;
    case 'INACTIVE_REFERENCE':
      return `Деактивовано: «${problem.name}»`;
  }
}

const changesAny = (problems: readonly RowProblem[], kind: 'SKIP' | 'SET_TO_FILE'): boolean =>
  problems.some((problem) => problem.effective.kind !== kind);

type ImportReviewProps = { readonly review: ImportPreviewDto };

/**
 * The working screen of an import: the totals the next click would write, the unknown names, the
 * registry cards the file can enrich, and the problems grouped by kind with the actions each offers. Every control writes a decision into
 * the form; the review is recomputed from the whole request, so the screen never disagrees with
 * what `commit` writes.
 */
export function ImportReview({ review }: ImportReviewProps) {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const { totals } = review;
  const byKind = problemOrder
    .map((kind) => ({ kind, problems: review.problems.filter((problem) => problem.kind === kind) }))
    .filter((group) => group.problems.length > 0);

  /** Writes `kind` for every problem it would change; a decision equal to the current one is noise. */
  function applyToAll(problems: readonly RowProblem[], kind: 'SKIP' | 'SET_TO_FILE'): void {
    let decisions = getValues('decisions');
    for (const problem of problems) {
      if (problem.effective.kind === kind) continue;
      decisions = withRowDecision(decisions, {
        row: problem.row,
        problem: problem.kind,
        action: { kind },
      });
    }
    setValue('decisions', decisions);
  }

  /** Drops only the decisions the review rejected; every other one stays. */
  function dropRejectedDecisions(): void {
    const { rows, references, enrichments } = review.rejectedDecisions;
    const decisions = getValues('decisions');
    setValue('decisions', {
      rows: decisions.rows.filter((decision) => !rows.includes(decision.row)),
      references: decisions.references.filter(
        (decision) =>
          !references.some(
            (rejected) => rejected.field === decision.field && rejected.name === decision.name,
          ),
      ),
      enrichments: decisions.enrichments.filter(
        (decision) => !enrichments.includes(decision.cardId),
      ),
    });
  }

  return (
    <Flex vertical gap={16}>
      <Descriptions
        size="small"
        bordered
        column={{ xs: 1, md: 2 }}
        items={[
          { key: 'cards', label: 'Нових карток', children: totals.newCards },
          { key: 'generated', label: 'З автономером', children: totals.generatedNumbers },
          { key: 'up', label: 'Наявних карток збільшено', children: totals.existingCardsIncreased },
          {
            key: 'down',
            label: 'Наявних карток зменшено',
            children: totals.existingCardsDecreased,
          },
          { key: 'receipts', label: 'Надходжень', children: totals.receipts },
          { key: 'writeOffs', label: 'Технічних списань', children: totals.writeOffs },
          { key: 'enriched', label: 'Карток доповнено', children: totals.cardsEnriched },
          { key: 'refs', label: 'Нових записів довідників', children: totals.newReferences },
          { key: 'merged', label: 'Об’єднано дублів у файлі', children: totals.rowsMerged },
          { key: 'duplicates', label: 'Можливих дублів', children: totals.possibleDuplicates },
          { key: 'skipped', label: 'Рядків без руху майна', children: totals.rowsSkipped },
        ]}
      />

      {hasRejectedDecisions(review) ? (
        <Alert
          type="warning"
          showIcon
          title="Частина рішень більше не потрібна"
          description="Вони стосуються рядків, назв чи доповнень карток, які змінилися. Імпорт не запуститься, доки ви не приберете ці рішення; прибране рішення доповнення повертає картку до типового вибору."
          action={
            <Button size="small" onClick={dropRejectedDecisions}>
              Прибрати ці рішення
            </Button>
          }
        />
      ) : null}

      {review.referenceProblems.length > 0 ? (
        <Flex vertical gap={8}>
          <Typography.Title level={5}>Невідомі назви</Typography.Title>
          <Typography.Text type="secondary">
            Назви, яких немає в довідниках. Запис створюється лише тоді, коли назву використає
            рядок, що імпортується, або доповнення картки, яке ви додаєте; одруківку вкажіть як
            наявний запис. Для книги, категорії чи джерела пропуск стосується лише рядків нових
            карток: наявній картці така назва просто не доповнюється, а її рядок імпортується далі.
          </Typography.Text>
          <Table<ReferenceProblem>
            size="small"
            pagination={{ hideOnSinglePage: true }}
            scroll={{ y: 'calc(100vh - 380px)' }}
            rowKey={(problem) => `${problem.field}:${problem.foldedName}`}
            dataSource={[...review.referenceProblems]}
            columns={[
              { title: 'Довідник', render: (_, problem) => referenceFieldCopy[problem.field] },
              { title: 'Назва у файлі', dataIndex: 'name' },
              { title: 'Рядків', dataIndex: 'rowCount', align: 'right' },
              {
                title: 'Що зробити',
                render: (_, problem) => (
                  <Select
                    size="small"
                    aria-label={`Що зробити з «${problem.name}»`}
                    value={
                      problem.effective.kind === 'USE_EXISTING'
                        ? `USE_EXISTING:${problem.effective.id}`
                        : problem.effective.kind
                    }
                    options={[
                      { value: 'CREATE', label: 'Створити' },
                      ...review.references[problem.field].map((record) => ({
                        value: `USE_EXISTING:${record.id}`,
                        label: `Це те саме, що «${record.name}»`,
                      })),
                      { value: 'SKIP_ROWS', label: referenceSkipCopy[problem.field] },
                    ]}
                    showSearch={{ optionFilterProp: 'label' }}
                    onChange={(value) =>
                      setValue(
                        'decisions',
                        withReferenceDecision(getValues('decisions'), {
                          field: problem.field,
                          name: problem.foldedName,
                          action: value.startsWith('USE_EXISTING:')
                            ? { kind: 'USE_EXISTING', id: value.slice('USE_EXISTING:'.length) }
                            : { kind: value === 'SKIP_ROWS' ? 'SKIP_ROWS' : 'CREATE' },
                        }),
                      )
                    }
                    style={{ minWidth: 280 }}
                  />
                ),
              },
            ]}
          />
        </Flex>
      ) : null}

      <CardEnrichmentReview review={review} />

      {byKind.map(({ kind, problems }) => (
        <Flex vertical gap={8} key={kind}>
          <Flex justify="space-between" align="center" wrap gap={8}>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {problemCopy[kind].title} ({problems.length})
            </Typography.Title>
            <Flex gap={8}>
              {kind === 'EXISTING_CARD' ? (
                <>
                  {changesAny(problems, 'SKIP') ? (
                    <Button size="small" onClick={() => applyToAll(problems, 'SKIP')}>
                      Залишити всі як в обліку
                    </Button>
                  ) : null}
                  {changesAny(problems, 'SET_TO_FILE') ? (
                    <Button size="small" onClick={() => applyToAll(problems, 'SET_TO_FILE')}>
                      Привести всі до файла
                    </Button>
                  ) : null}
                </>
              ) : kind !== 'INVALID_NUMBER' &&
                problems.every((problem) => problem.actions.includes('SKIP')) &&
                changesAny(problems, 'SKIP') ? (
                <Button size="small" onClick={() => applyToAll(problems, 'SKIP')}>
                  Пропустити всі в групі
                </Button>
              ) : null}
            </Flex>
          </Flex>
          <Typography.Text type="secondary">{problemCopy[kind].hint}</Typography.Text>
          <Table<RowProblem>
            size="small"
            pagination={{ hideOnSinglePage: false }}
            scroll={{ y: 'calc(100vh - 380px)' }}
            rowKey={(problem) => `${problem.row}:${problem.kind}`}
            dataSource={[...problems]}
            columns={[
              { title: 'Рядок', dataIndex: 'row', width: 80 },
              { title: 'Позиція', dataIndex: 'label' },
              { title: 'Що не так', render: (_, problem) => describe(problem) },
              { title: 'Що зробити', render: (_, problem) => <ProblemActions problem={problem} /> },
            ]}
          />
        </Flex>
      ))}
    </Flex>
  );
}
