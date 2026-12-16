// Claves de caché de TanStack Query: una sola lista (['tasks', '']); el filtro se aplica en el navegador
export const taskKeys = {
  all: ['tasks'],
  list: (q) => ['tasks', q],
}
