import React from 'react';
import type { QueryState } from '../state/useQuery';
import { ErrorState, LoadingSkeleton } from './States';

/** Renders loading skeleton / error state / content for a query. */
export function QueryView<T>({
  query,
  children,
  skeleton,
}: {
  query: QueryState<T>;
  children: (data: T) => React.ReactNode;
  skeleton?: React.ReactNode;
}) {
  if (query.loading) {
    return <>{skeleton ?? <LoadingSkeleton />}</>;
  }
  if (query.error && query.data === undefined) {
    return <ErrorState error={query.error} onRetry={query.reload} />;
  }
  if (query.data === undefined) {
    return <LoadingSkeleton />;
  }
  return <>{children(query.data)}</>;
}
