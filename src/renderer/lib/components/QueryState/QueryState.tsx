import type { ReactElement, ReactNode } from 'react';
import { AlertState } from '../AlertState';
import { EmptyState } from '../EmptyState';
import { LoadingState } from '../LoadingState';

export type QueryStateProps<Data> = {
  readonly query: {
    readonly data: Data | undefined;
    readonly isLoading: boolean;
    readonly isError: boolean;
  };
  readonly loading: string;
  readonly failed: string;
  /** Shown when the query resolved to nothing (the record does not exist). */
  readonly missing?: string;
  readonly children: (data: NonNullable<Data>) => ReactNode;
};

/**
 * Renders the loading, failed and not-found states of one query, and the
 * content once data has arrived. A page keeps its own `Page` chrome around it.
 */
export function QueryState<Data>({
  query,
  loading,
  failed,
  missing = 'Не знайдено',
  children,
}: QueryStateProps<Data>): ReactElement {
  if (query.isLoading) return <LoadingState description={loading} />;
  if (query.isError) return <AlertState description={failed} />;
  if (query.data === undefined || query.data === null) return <EmptyState description={missing} />;
  return <>{children(query.data as NonNullable<Data>)}</>;
}
