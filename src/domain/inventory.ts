export type Holder = {
  locationId: string;
  personId: string | null;
};

export type BalanceDelta = {
  inventoryItemId: string;
  holder: Holder;
  quantityDelta: number;
};
