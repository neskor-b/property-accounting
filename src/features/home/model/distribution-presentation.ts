import type {
  HomeDistributionDimension,
  HomeDistributionDto,
  HomeDistributionRowDto,
} from '../../../shared/home/contract';
import type { HomeSelection } from './home-search-params';

/** The dimension label is shared by selection controls and accessible chart titles. */
export const dimensionLabels: Record<HomeDistributionDimension, string> = {
  SOURCE: 'Джерело надходження',
  CATEGORY: 'Категорія майна',
  BOOK: 'Книга обліку',
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  SERVICE: 'Стан експлуатації',
};
/** Overlapping position counts cannot be represented as sectors of a whole. */
export function hasOverlappingPositions(dimension: HomeDistributionDimension): boolean {
  return dimension === 'LOCATION' || dimension === 'PERSON' || dimension === 'SERVICE';
}
/** Formats the global value denominator consistently across every chart page and table. */
export function formatDistributionShare(valueMinor: number, totalValueMinor: number): string {
  return totalValueMinor === 0
    ? '—'
    : new Intl.NumberFormat('uk-UA', { style: 'percent', maximumFractionDigits: 2 }).format(
        valueMinor / totalValueMinor,
      );
}
/** Sorts and paginates presentation only; the already allocated accounting values are unchanged. */
export function getDistributionPresentation(input: {
  readonly distribution: HomeDistributionDto;
  readonly metric: HomeSelection['metric'];
  readonly view: HomeSelection['view'];
  readonly page: number;
  readonly totalValueMinor: number;
}) {
  const value = (row: HomeDistributionRowDto) =>
    input.metric === 'VALUE' ? row.valueMinor : row.positionCount;
  const compareGroups = (a: HomeDistributionRowDto, b: HomeDistributionRowDto) =>
    value(b) - value(a) || a.name.localeCompare(b.name, 'uk-UA') || a.key.localeCompare(b.key);
  const sortedGroups = input.distribution.groups
    .map((group) =>
      group.children ? { ...group, children: [...group.children].sort(compareGroups) } : group,
    )
    .sort(compareGroups);
  const positiveGroups = sortedGroups.filter((row) => value(row) > 0);
  const overlapping =
    input.metric === 'POSITIONS' && hasOverlappingPositions(input.distribution.dimension);
  const donutAvailable = !overlapping && positiveGroups.length >= 1 && positiveGroups.length <= 6;
  const notice =
    input.view !== 'DONUT' || donutAvailable
      ? null
      : overlapping
        ? 'Для позицій, що перетинаються, показано смуги.'
        : positiveGroups.length > 6
          ? 'Для понад шести додатних груп показано смуги.'
          : 'Немає додатних значень для кільця; показано смуги.';
  const page = Math.min(input.page, Math.max(1, Math.ceil(sortedGroups.length / 10)));
  return {
    sortedGroups,
    positiveGroups,
    pageGroups: sortedGroups.slice((page - 1) * 10, page * 10),
    page,
    maximum: Math.max(1, ...sortedGroups.map(value)),
    effectiveView: input.view === 'DONUT' && !donutAvailable ? ('BAR' as const) : input.view,
    notice,
    zeroGroupCount: sortedGroups.length - positiveGroups.length,
    donutAvailable,
  };
}
