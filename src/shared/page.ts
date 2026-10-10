/** A serializable page of screen rows, with applied pagination. */
export type PageDto<Value> = {
  readonly items: readonly Value[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};
