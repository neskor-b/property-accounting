import { Flex, Typography } from 'antd';

/** A card count that may still be loading or may have failed. */
type CardCount = {
  readonly isFetching: boolean;
  readonly isError?: boolean;
  readonly total: number | undefined;
};

type InventoryListFooterProps = {
  /** Cards matching the search and filters, across every page. */
  readonly selection: CardCount;
  /** Cards without search and filters, archived ones included; shown only while `isRestricted`. */
  readonly overall: CardCount;
  /** True while a search or an applied filter narrows the list. */
  readonly isRestricted: boolean;
};

function formatCount({ isError, isFetching, total }: CardCount): string {
  if (isError) return 'Не вдалося завантажити';
  if (isFetching) return '…';
  return (total ?? 0).toLocaleString('uk-UA');
}

/**
 * The inventory table footer of §8.2: «Усього позицій: N», or «За пошуком і фільтрами: N» with the
 * overall count beside it while the list is narrowed. It counts cards, not physical balances.
 */
export function InventoryListFooter({
  selection,
  overall,
  isRestricted,
}: InventoryListFooterProps) {
  return (
    <Flex gap="large" align="center" wrap="wrap" role="status" aria-live="polite">
      <Typography.Text>
        {isRestricted ? 'За пошуком і фільтрами: ' : 'Усього позицій: '}
        <Typography.Text strong>{formatCount(selection)}</Typography.Text>
      </Typography.Text>
      {isRestricted && (
        <Typography.Text type="secondary">
          Усього позицій: <Typography.Text strong>{formatCount(overall)}</Typography.Text>
        </Typography.Text>
      )}
    </Flex>
  );
}
