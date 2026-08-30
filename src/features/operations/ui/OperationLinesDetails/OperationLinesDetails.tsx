import { Link } from '@tanstack/react-router';
import { Typography } from 'antd';
import type {
  OperationCardLineDto,
  OperationQuantityImpactDto,
} from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import styles from './OperationLinesDetails.module.css';

type OperationLinesDetailsProps = {
  readonly lines: readonly OperationCardLineDto[];
};

function formatSignedQuantity(quantityMilli: number, unit: string): string {
  const sign = quantityMilli > 0 ? '+' : quantityMilli < 0 ? '−' : '';
  return `${sign}${formatQuantity(Math.abs(quantityMilli), unit)}`;
}

function QuantityMetric({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className={styles.metric}>
      <Typography.Text className={styles.metricLabel}>{label}</Typography.Text>
      <Typography.Text strong className={styles.metricValue}>{value}</Typography.Text>
    </div>
  );
}

function QuantityImpact({
  side,
  impact,
  unit,
}: {
  readonly side: 'Сторона вибуття' | 'Сторона надходження';
  readonly impact: OperationQuantityImpactDto;
  readonly unit: string;
}) {
  return (
    <div className={styles.impact}>
      <Typography.Text strong className={styles.impactTitle}>{side}</Typography.Text>
      <div className={styles.metrics}>
        <QuantityMetric label="До операції" value={formatQuantity(impact.beforeMilli, unit)} />
        <QuantityMetric label="Зміна" value={formatSignedQuantity(impact.changeMilli, unit)} />
        <QuantityMetric label="Після операції" value={formatQuantity(impact.afterMilli, unit)} />
      </div>
    </div>
  );
}

export function OperationLinesDetails({ lines }: OperationLinesDetailsProps) {
  return (
    <div className={styles.content}>
      <div className={styles.lines}>
        {lines.map((line) => (
          <article
            key={line.inventoryItemId}
            className={styles.line}
            aria-label={`Деталі кількості: ${line.inventoryName}`}
          >
            <div className={styles.lineHeader}>
              <div className={styles.inventory}>
                <Typography.Text strong className={styles.inventoryName}>
                  {line.inventoryName}
                </Typography.Text>
                {/* §8: кожна згадка майна веде на його картку. */}
                <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
                  {`Інвентарний номер ${line.inventoryNumber}`}
                </Link>
              </div>
              <div className={styles.operationQuantity}>
                <Typography.Text className={styles.operationQuantityLabel}>
                  Кількість в операції
                </Typography.Text>
                <Typography.Text strong className={styles.operationQuantityValue}>
                  {formatQuantity(line.quantityMilli, line.unit)}
                </Typography.Text>
              </div>
            </div>

            <div className={styles.impacts}>
              {line.sourceQuantityImpact ? (
                <QuantityImpact
                  side="Сторона вибуття"
                  impact={line.sourceQuantityImpact}
                  unit={line.unit}
                />
              ) : null}
              {line.destinationQuantityImpact ? (
                <QuantityImpact
                  side="Сторона надходження"
                  impact={line.destinationQuantityImpact}
                  unit={line.unit}
                />
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <Typography.Text type="secondary" className={styles.explanation}>
        Для проведеної операції показано залишок у фактичному порядку проведення;
        для чернетки — прогноз від поточного залишку.
      </Typography.Text>
    </div>
  );
}
