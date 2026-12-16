package task_test

import (
	"reflect"
	"strings"
	"testing"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

func TestTokens(t *testing.T) {
	cases := []struct {
		name, title, desc string
		want              []string
	}{
		// REQ-21: acentos, mayúsculas y sin repetidos.
		{"REQ-21", "Reunión con Equipo", "revisar la demo de la reunión",
			[]string{"reunion", "con", "equipo", "revisar", "la", "demo", "de"}},
		{"ñ y dígitos", "Año 2026: Mañana", "", []string{"ano", "2026", "manana"}},
		{"símbolos separan", "pan-dulce, ¡hola!", "a_b/c", []string{"pan", "dulce", "hola", "a", "b", "c"}},
		{"vacío", "", "", []string{}},
		{"solo símbolos", "¡¿...?!", "  ", []string{}},
		{"repetidos con distinto caso", "DEMO demo Démo", "", []string{"demo"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := task.Tokens(c.title, c.desc)
			if !reflect.DeepEqual(got, c.want) {
				t.Fatalf("Tokens = %#v, se esperaba %#v", got, c.want)
			}
		})
	}
}

func TestNormalizeQuery(t *testing.T) {
	ok := map[string]string{
		"REUNION":               "reunion",
		"REUNIÓN":               "reunion",
		"reunión":               "reunion",
		"Mañana":                "manana",
		"2026":                  "2026",
		"":                      "",
		strings.Repeat("á", 50): strings.Repeat("a", 50),
	}
	for in, want := range ok {
		got, err := task.NormalizeQuery(in)
		if err != nil || got != want {
			t.Fatalf("NormalizeQuery(%q) = %q, %v; se esperaba %q", in, got, err, want)
		}
	}
	for _, in := range []string{"pan-dulce", "hola!", "dos palabras", " x", "a_b", strings.Repeat("a", 51)} {
		if _, err := task.NormalizeQuery(in); fieldOfErr(err) != "q" {
			t.Fatalf("NormalizeQuery(%q): err = %v, se esperaba ValidationError q", in, err)
		}
	}
}

// Una palabra de la tarea, escrita como sea, se encuentra entre sus tokens.
func TestQueryMatchesTokens(t *testing.T) {
	tokens := task.Tokens("Reunión con Equipo", "Año nuevo")
	for _, q := range []string{"REUNIÓN", "reunion", "EQUIPO", "año", "ANO"} {
		w, err := task.NormalizeQuery(q)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, tok := range tokens {
			found = found || tok == w
		}
		if !found {
			t.Fatalf("%q (%q) no está en %v", q, w, tokens)
		}
	}
}

func fieldOfErr(err error) string {
	ve, ok := err.(*task.ValidationError)
	if !ok || len(ve.Errors) == 0 {
		return ""
	}
	return ve.Errors[0].Field
}
