import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../api/client';

const mounted: Record<string, number> = {};

/** Clears the "NEW" flags when the player leaves the page (keeps them visible while browsing). */
export function useMarkSeenOnLeave(endpoint: string, queryKey: string) {
  const qc = useQueryClient();
  useEffect(() => {
    mounted[endpoint] = (mounted[endpoint] ?? 0) + 1;
    return () => {
      mounted[endpoint]!--;
      setTimeout(() => {
        if (mounted[endpoint] === 0)
          void api.post(endpoint).then(() => qc.invalidateQueries({ queryKey: [queryKey] }));
      }, 50);
    };
  }, [endpoint, queryKey, qc]);
}
