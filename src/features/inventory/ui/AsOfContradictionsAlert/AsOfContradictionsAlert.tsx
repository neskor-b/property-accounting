import { Alert } from 'antd';
import type { InventoryAsOfContradictionDto } from '../../../../shared/inventory/contract';
import { formatDate } from '../../../../renderer/lib/format-date';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';

// Names every share the date's journal left negative. Shown above the table; renders nothing
// when the dates agree.
type AsOfContradictionsAlertProps = {
  readonly contradictions: readonly InventoryAsOfContradictionDto[];
};

function shareLabel(share: InventoryAsOfContradictionDto): string {
  return [
    share.nomenclatureNumber,
    share.name,
    share.locationName,
    share.personName,
    share.servedSince ? `в експлуатації з ${formatDate(share.servedSince)}` : null,
    formatQuantityNumber(share.quantityMilli),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

export function AsOfContradictionsAlert({ contradictions }: AsOfContradictionsAlertProps) {
  if (contradictions.length === 0) {
    return null;
  }
  return (
    <Alert
      type="warning"
      showIcon
      title="Суперечливі дати операцій"
      description={
        <>
          <p style={{ margin: 0 }}>
            Станом на цю дату залишок цих часток від’ємний: операцію внесено заднім числом раніше за
            надходження. Перевірте дати операцій. Такі частки не входять до таблиці.
          </p>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 20 }}>
            {contradictions.map((share) => (
              <li
                key={`${share.inventoryItemId}:${share.locationName}:${share.personName}:${share.servedSince}`}
              >
                {shareLabel(share)}
              </li>
            ))}
          </ul>
        </>
      }
    />
  );
}
