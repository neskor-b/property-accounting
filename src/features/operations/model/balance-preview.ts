import type { AvailableBalanceDto } from '../../../shared/contracts';

/** One side of the operation's balance preview, as one state instead of parallel flags. */
export type PreviewSide =
  | { readonly status: 'off' }
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly balances: readonly AvailableBalanceDto[] };

/**
 * The state of one preview side from its balances query. `off` means the side is not asked for
 * (the mechanism lacks it, or no holder or item is chosen yet); an error wins over earlier data.
 */
export function previewSide(query: {
  readonly enabled: boolean;
  readonly data: readonly AvailableBalanceDto[] | undefined;
  readonly isError: boolean;
}): PreviewSide {
  if (!query.enabled) return { status: 'off' };
  if (query.isError) return { status: 'failed' };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', balances: query.data };
}

/** The item's shares at the source holder; `null` until the side is `ready`, `[]` when the holder has none. */
export function lineShares(
  side: PreviewSide,
  inventoryItemId: string,
): readonly AvailableBalanceDto[] | null {
  return side.status === 'ready'
    ? side.balances.filter((share) => share.inventoryItemId === inventoryItemId)
    : null;
}
