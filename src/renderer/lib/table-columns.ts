/**
 * What a table tells the column picker and the visibility hook: an id for the remembered choice
 * and a header text per column key. The keys here are the `key`s of the table's columns; a column
 * the user may not hide (row actions) is simply left out.
 */
export type TableColumns<TKey extends string = string> = {
  readonly tableId: string;
  readonly labels: Readonly<Record<TKey, string>>;
};

export function defineTableColumns<const TLabels extends Readonly<Record<string, string>>>(
  tableId: string,
  labels: TLabels,
): TableColumns<Extract<keyof TLabels, string>> {
  return { tableId, labels };
}
