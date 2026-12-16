// Actualizaciones puras de la caché de la lista: { pages: [{ items, nextCursor }], pageParams }.
// Devuelven el mismo `data` si no hay cambio y `undefined` si no hay datos.

const mapPages = (data, fn) => {
  let changed = false
  const pages = data.pages.map((page) => {
    const items = fn(page.items)
    if (items === page.items) return page
    changed = true
    return { ...page, items }
  })
  return changed ? { ...data, pages } : data
}

export function prependTask(data, task) {
  if (!data) return data
  if (data.pages.some((p) => p.items.some((t) => t.id === task.id)) || data.pages.length === 0) return data
  const [first, ...rest] = data.pages
  return { ...data, pages: [{ ...first, items: [task, ...first.items] }, ...rest] }
}

export function replaceTask(data, task) {
  if (!data) return data
  return mapPages(data, (items) =>
    items.some((t) => t.id === task.id) ? items.map((t) => (t.id === task.id ? task : t)) : items,
  )
}

export function removeTask(data, id) {
  if (!data) return data
  return mapPages(data, (items) => (items.some((t) => t.id === id) ? items.filter((t) => t.id !== id) : items))
}

// Aplica cambios parciales a una tarea (para la actualización optimista)
export function patchTask(data, id, changes) {
  if (!data) return data
  const found = data.pages.flatMap((p) => p.items).find((t) => t.id === id)
  return found ? replaceTask(data, { ...found, ...changes }) : data
}
