import { formatUkrainianCount } from '../../../renderer/lib/format-ukrainian-count';
import type { InventoryUsageLinkDto } from '../../../shared/inventory/contract';

const usageCopy: Readonly<
  Record<
    InventoryUsageLinkDto['code'],
    {
      readonly one: string;
      readonly few: string;
      readonly many: string;
      readonly other: string;
    }
  >
> = {
  OPERATION: { one: 'операція', few: 'операції', many: 'операцій', other: 'операції' },
  DOCUMENT: {
    one: 'ручне прикріплення документа',
    few: 'ручні прикріплення документів',
    many: 'ручних прикріплень документів',
    other: 'ручного прикріплення документа',
  },
  BALANCE: {
    one: 'рядок залишків (зокрема нульовий)',
    few: 'рядки залишків (зокрема нульові)',
    many: 'рядків залишків (зокрема нульові)',
    other: 'рядка залишків (зокрема нульові)',
  },
};

const draftForms = { one: 'чернетка', few: 'чернетки', many: 'чернеток', other: 'чернетки' };

/** Explains every incoming reference count, including drafts among the distinct operations. */
export function inventoryDeletionMessage(links: readonly InventoryUsageLinkDto[]): string {
  const reasons = links.map((link) => {
    const count = formatUkrainianCount(link.count, usageCopy[link.code]);
    return link.code === 'OPERATION'
      ? `${count} (з них ${formatUkrainianCount(link.draftCount, draftForms)})`
      : count;
  });
  return `Не можна видалити: ${reasons.join('; ')}.`;
}
