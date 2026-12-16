import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServices } from '../services/ServicesProvider.jsx'
import { taskKeys } from './queryKeys.js'
import { prependTask, replaceTask, removeTask, patchTask } from './cacheUpdates.js'

// PATTERN: Custom Hooks — la UI crea tareas sin conocer la caché ni el repositorio
export function useCreateTask() {
  const { tasksRepository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input) => tasksRepository.createTask(input),
    onSuccess: (task) => {
      // D3: la nueva tarea va arriba de la lista completa; las búsquedas inactivas se descartan
      // y la activa se vuelve a pedir (así la vista no se queda en blanco)
      const isSearch = (q) => q.queryKey[1] !== ''
      queryClient.setQueryData(taskKeys.list(''), (data) => prependTask(data, task))
      queryClient.removeQueries({ queryKey: taskKeys.all, type: 'inactive', predicate: isSearch })
      queryClient.invalidateQueries({ queryKey: taskKeys.all, type: 'active', predicate: isSearch })
    },
  })
}

const patchAll = (queryClient, fn) => queryClient.setQueriesData({ queryKey: taskKeys.all }, fn)

// PATTERN: Custom Hooks — el toggle optimista (y su reversión) vive aquí, no en la UI
export function useToggleTask() {
  const { tasksRepository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, completed }) => tasksRepository.updateTask(id, { completed }),
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: taskKeys.all })
      patchAll(queryClient, (d) => patchTask(d, id, { completed }))
    },
    onError: (err, { id, completed }) => {
      // 404: la tarea ya no existe, se quita en vez de restaurarla
      if (err?.status === 404) return patchAll(queryClient, (d) => removeTask(d, id))
      // solo se revierte esta tarea: un snapshot pisaría toggles concurrentes y otros cambios
      patchAll(queryClient, (d) => patchTask(d, id, { completed: !completed }))
    },
    onSuccess: (task) => patchAll(queryClient, (d) => replaceTask(d, task)),
  })
}

export function useDeleteTask() {
  const { tasksRepository } = useServices()
  const queryClient = useQueryClient()
  const remove = (id) => patchAll(queryClient, (d) => removeTask(d, id))
  return useMutation({
    mutationFn: (id) => tasksRepository.deleteTask(id),
    onSuccess: (_d, id) => remove(id),
    onError: (err, id) => {
      if (err?.status === 404) remove(id)
    },
  })
}
