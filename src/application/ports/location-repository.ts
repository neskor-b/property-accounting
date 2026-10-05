export interface LocationRepository<Transaction> {
  rename(input: { transaction: Transaction; id: string; name: string }): void;
}
