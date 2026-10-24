/** What a filter panel narrows besides its own draft: the screen's search text and balances. */
export type InventoryFilterSelection = {
  readonly query: string;
  readonly context:
    | { readonly kind: 'CURRENT' }
    | { readonly kind: 'AS_OF'; readonly asOf: string }
    | { readonly kind: 'TURNOVER'; readonly from: string; readonly to: string };
};
