// Claves de caché de TanStack Query: una por filtro de búsqueda
export const taskKeys = {
  all: ['tasks'],
  list: (q) => ['tasks', q],
}
