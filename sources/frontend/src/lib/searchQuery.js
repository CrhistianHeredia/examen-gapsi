// Búsqueda en el navegador (D22–D23): sin acentos ni mayúsculas, por subcadena
export function normalizeText(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

// Cada palabra del texto debe aparecer en título + descripción; texto vacío = todas
export function matchesSearch(task, text) {
  const words = normalizeText(text.trim()).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalizeText(`${task.title} ${task.description ?? ''}`)
  return words.every((w) => haystack.includes(w))
}
