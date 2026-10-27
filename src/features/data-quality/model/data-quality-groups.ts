import type {
  DataQualityGroupCode,
  DataQualityGroupDto,
  DataQualityReportDto,
} from '../../../shared/data-quality/contract';

/** Title and hint of every check; the single place the closed set of checks maps to copy. */
export const dataQualityGroupTexts = {
  CARD_WITHOUT_INVENTORY_NUMBER: {
    title: 'Картки без інвентарного номера',
    hint: 'Відкрийте картку й заповніть інвентарний номер, якщо він є у джерелі.',
  },
  CARD_WITHOUT_NOMENCLATURE_NUMBER: {
    title: 'Картки без номенклатурного номера',
    hint: 'Відкрийте картку й заповніть номенклатурний номер.',
  },
  CARD_WITHOUT_ACCOUNTING_BOOK: {
    title: 'Картки без книги обліку',
    hint: 'Відкрийте картку й оберіть книгу обліку.',
  },
  CARD_WITHOUT_CATEGORY: {
    title: 'Картки без категорії',
    hint: 'Відкрийте картку й оберіть категорію.',
  },
  CARD_WITHOUT_SOURCE: {
    title: 'Картки без джерела надходження',
    hint: 'Відкрийте картку й оберіть джерело надходження.',
  },
  CARD_WITHOUT_PRICE: {
    title: 'Картки без ціни',
    hint: 'Ціна за одиницю дорівнює нулю: вартість таких карток у звітах нульова.',
  },
  SIMILAR_CARD_NAMES: {
    title: 'Картки зі схожими назвами',
    hint: 'Назви збігаються з точністю до регістру, пробілів і розділових знаків, а номери різні: можливо, це дублікат.',
  },
  PERSON_WITHOUT_BALANCE: {
    title: 'Особи без залишків',
    hint: 'У активної особи немає майна: якщо вона більше не відповідає за майно, її можна деактивувати.',
  },
  UNUSED_REFERENCE: {
    title: 'Невикористані записи довідників',
    hint: 'Активний запис, на який ніхто не посилається: його можна деактивувати.',
  },
} as const satisfies Record<
  DataQualityGroupCode,
  { readonly title: string; readonly hint: string }
>;

/** How many problems a check found: rows, or clusters of similar names. */
export function groupProblemCount(group: DataQualityGroupDto): number {
  return group.code === 'SIMILAR_CARD_NAMES' ? group.clusters.length : group.items.length;
}

export function reportProblemCount(report: DataQualityReportDto): number {
  return report.groups.reduce((total, group) => total + groupProblemCount(group), 0);
}
