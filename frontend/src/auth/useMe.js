import { useQuery } from '@tanstack/react-query'
import { useServices } from '../services/ServicesProvider.jsx'

// Usuario actual (GET /me); no cambia durante la sesión
export function useMe() {
  const { tasksRepository } = useServices()
  const { data, isPending } = useQuery({
    queryKey: ['me'],
    queryFn: () => tasksRepository.getMe(),
    staleTime: Infinity,
  })
  return { me: data, isPending }
}
