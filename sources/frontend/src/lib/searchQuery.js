// Una sola palabra (letras con sus acentos, también combinados, y números), 1–50
// caracteres; mismo conjunto que el pattern de `q` en oas/openapi.yaml. Vacío = sin filtro
const WORD = /^[\p{L}\p{M}\p{N}]{1,50}$/u

export function normalizeSearch(text) {
  const trimmed = text.trim()
  if (trimmed === '') return { q: '', valid: true }
  // Minúsculas: el back no distingue mayúsculas, así «Demo» y «demo» comparten caché
  // (los acentos se conservan: el back los normaliza)
  return { q: trimmed.toLocaleLowerCase(), valid: WORD.test(trimmed) }
}
