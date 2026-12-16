package task

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// MaxQuery es la longitud máxima de q en runas (contrato: maxLength 50).
const MaxQuery = 50

// fold pasa a minúsculas y quita acentos (NFD sin marcas Mn). Es la única
// normalización de búsqueda: la usan tanto la escritura (Tokens) como la
// consulta (NormalizeQuery), así ambas coinciden siempre (AD-6). La ñ queda n.
func fold(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

func isSeparator(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }

// Tokens devuelve las palabras normalizadas de título y descripción, sin
// repetidos y en orden de aparición (AD-6). Se guardan como searchTokens.
func Tokens(title, description string) []string {
	words := strings.FieldsFunc(fold(title+" "+description), isSeparator)
	seen := make(map[string]bool, len(words))
	out := make([]string, 0, len(words))
	for _, w := range words {
		if !seen[w] {
			seen[w] = true
			out = append(out, w)
		}
	}
	return out
}

// NormalizeQuery valida q (una sola palabra de letras y dígitos, ≤50 runas) y
// la devuelve normalizada igual que Tokens (INV-5). q vacío devuelve "" sin
// error: equivale a no filtrar.
func NormalizeQuery(q string) (string, error) {
	if q == "" {
		return "", nil
	}
	if utf8.RuneCountInString(q) > MaxQuery {
		return "", invalid("q", "debe tener como máximo 50 caracteres")
	}
	w := fold(q)
	if w == "" || strings.IndexFunc(w, isSeparator) >= 0 {
		return "", invalid("q", "debe ser una sola palabra de letras y dígitos")
	}
	return w, nil
}
