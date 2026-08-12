export type AccountingApi = Readonly<Record<never, never>>;

declare global {
  interface Window {
    accountingApi: AccountingApi;
  }
}
