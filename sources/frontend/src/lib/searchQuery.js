// Búsqueda en el navegador (D22–D23): sin acentos ni mayúsculas, por subcadena.
// toLowerCase (no toLocaleLowerCase) para no depender del idioma del navegador (caso turco)
export function normalizeText(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// Palabras del texto buscado ya normalizadas; se calculan una vez por búsqueda
export function searchWords(text) {
  return normalizeText(text.trim()).split(/\s+/).filter(Boolean)
}

// Texto normalizado de una tarea; se guarda por objeto para no repetirlo en cada pulsación
const haystacks = new WeakMap()
function haystack(task) {
  let h = haystacks.get(task)
  if (h === undefined) {
    h = normalizeText(`${task.title} ${task.description ?? ''}`)
    haystacks.set(task, h)
  }
  return h
}

// Cada palabra debe aparecer en título + descripción; sin palabras = todas.
// `text` puede ser el texto crudo o el resultado de searchWords
export function matchesSearch(task, text) {
  const words = Array.isArray(text) ? text : searchWords(text)
  if (words.length === 0) return true
  const h = haystack(task)
  return words.every((w) => h.includes(w))
}
