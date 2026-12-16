import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServices } from '../services/ServicesProvider.jsx'
import { taskKeys } from './queryKeys.js'
import { prependTask, replaceTask, removeTask, patchTask } from './cacheUpdates.js'

// PATTERN: Custom Hooks — la UI crea tareas sin conocer la caché ni el repositorio
// onCreated se llama justo antes de meter la tarea en la caché, para que la tarjeta monte ya marcada como nueva
export function useCreateTask({ onCreated } = {}) {
  const { tasksRepository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input) => tasksRepository.createTask(input),
    onSuccess: async (task) => {
      // Una página en vuelo pisaría el cambio al llegar (TanStack toma las páginas al empezar):
      // se cancela y la carga automática (D24) la vuelve a pedir. Sin datos aún (carga inicial)
      // no se cancela: revertiría a «pending» sin reintento y la petición ya traerá la tarea
      if (queryClient.getQueryData(taskKeys.list('')) !== undefined) {
        await queryClient.cancelQueries({ queryKey: taskKeys.list('') })
      }
      onCreated?.(task)
      // D3/D25: la nueva tarea va arriba de la lista completa (única caché); el filtro se recalcula solo
      queryClient.setQueryData(taskKeys.list(''), (data) => prependTask(data, task))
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
  // Se cancela una página en vuelo para que no reponga la tarea borrada al llegar
  const remove = async (id) => {
    await queryClient.cancelQueries({ queryKey: taskKeys.list('') })
    patchAll(queryClient, (d) => removeTask(d, id))
  }
  return useMutation({
    mutationFn: (id) => tasksRepository.deleteTask(id),
    onSuccess: (_d, id) => remove(id),
    onError: (err, id) => {
      if (err?.status === 404) return remove(id)
    },
  })
}
