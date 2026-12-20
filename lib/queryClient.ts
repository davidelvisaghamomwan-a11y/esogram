import { QueryClient } from '@tanstack/react-query';

/**
 * One QueryClient for the app. Profile prefetch, optimistic updates and the
 * root provider all share it, so a press-in starts the exact query the profile
 * screen will read.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 15 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
