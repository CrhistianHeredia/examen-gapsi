import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServices } from '../services/ServicesProvider.jsx'
import { taskKeys } from './queryKeys.js'
import { prependTask } from './cacheUpdates.js'

// PATTERN: Custom Hooks — la UI crea tareas sin conocer la caché ni el repositorio
export function useCreateTask() {
  const { tasksRepository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input) => tasksRepository.createTask(input),
    onSuccess: (task) => {
      // D3: la nueva tarea va arriba de la lista completa y se descartan las búsquedas cacheadas
      queryClient.setQueryData(taskKeys.list(''), (data) => prependTask(data, task))
      queryClient.removeQueries({ queryKey: taskKeys.all, predicate: (q) => q.queryKey[1] !== '' })
    },
  })
}
