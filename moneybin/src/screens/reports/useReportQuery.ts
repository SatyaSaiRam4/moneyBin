import type { Api } from '../../api/Api';
import { useQuery } from '../../state/useQuery';

/**
 * useQuery that remembers which filters the numbers belong to. If the phone is offline when the
 * filters change, useQuery quietly keeps the old numbers; `stale` is then true so the screen can say
 * "No internet. Showing what we saw last time." instead of passing them off as the new dates.
 */
export function useReportQuery<T>(
  fn: (api: Api) => Promise<T>,
  key: string,
) {
  const q = useQuery(async api => ({ key, data: await fn(api) }), [key]);
  const data = q.data?.data;
  return {
    data,
    loading: q.loading,
    error: q.error,
    reload: q.reload,
    stale: data !== undefined && (!!q.error || q.data?.key !== key),
  };
}
