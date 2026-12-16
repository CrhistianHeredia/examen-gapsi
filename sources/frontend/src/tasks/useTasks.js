import { useMemo } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useServices } from '../services/ServicesProvider.jsx'
import { taskKeys } from './queryKeys.js'

// PATTERN: Custom Hooks — la UI no conoce TanStack Query ni el cursor
export function useTasks(q = '') {
  const { tasksRepository } = useServices()
  const query = useInfiniteQuery({
    queryKey: taskKeys.list(q),
    queryFn: ({ pageParam }) => tasksRepository.listTasks({ q, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: Infinity,
  })

  // Aplana las páginas y descarta ids repetidos (se queda con la primera aparición)
  const tasks = useMemo(() => {
    const seen = new Set()
    const all = query.data?.pages.flatMap((p) => p.items) ?? []
    return all.filter((t) => !seen.has(t.id) && seen.add(t.id))
  }, [query.data])

  return {
    tasks,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isPending: query.isPending,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  }
}
