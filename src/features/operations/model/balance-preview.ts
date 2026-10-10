import type { AvailableBalanceDto } from '../../../shared/operations/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import {
  postingConsequences,
  type PostingConsequence,
  type PostingLine,
} from './posting-consequences';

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

/** Both sides of the preview: the balances every line of the operation is computed against. */
export type PreviewSides = { readonly source: PreviewSide; readonly destination: PreviewSide };

function readyBalances(side: PreviewSide): readonly AvailableBalanceDto[] {
  return side.status === 'ready' ? side.balances : [];
}

/**
 * The «було → стане» of one line against the shared balances of both sides. A line needs no other
 * line: one share cannot appear in two lines, so lines never draw on the same balance. A side that
 * is not `ready` counts as empty; the cell shows that side's state instead of numbers.
 */
export function lineConsequences(
  preview: PreviewSides,
  line: PostingLine,
  primitive: MovementPrimitive,
): readonly PostingConsequence[] {
  return postingConsequences({
    primitive,
    lines: [line],
    sourceBalances: readyBalances(preview.source),
    destinationBalances: readyBalances(preview.destination),
  });
}
