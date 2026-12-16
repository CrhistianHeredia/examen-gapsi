// Una sola palabra (letras/números Unicode), 1–50 caracteres; vacío = sin filtro
const WORD = /^[\p{L}\p{N}]{1,50}$/u

export function normalizeSearch(text) {
  const q = text.trim()
  if (q === '') return { q: '', valid: true }
  return { q, valid: WORD.test(q) }
}
