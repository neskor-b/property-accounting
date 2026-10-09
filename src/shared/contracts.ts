export type PageDto<Value> = {
  readonly items: readonly Value[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};

/** Empty legacy transport, removed after the final feature migration. */
export type LegacyAccountingApi = Readonly<Record<never, never>>;
