package task_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

func clock(start time.Time) func() time.Time {
	n := 0
	return func() time.Time {
		n++
		return start.Add(time.Duration(n) * time.Second)
	}
}

func fieldOf(t *testing.T, err error) string {
	t.Helper()
	var ve *task.ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, se esperaba ValidationError", err)
	}
	return ve.Errors[0].Field
}

func TestCreate(t *testing.T) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 123456789, time.FixedZone("X", -6*3600))
	svc := task.NewService(store.NewMemory(), func() time.Time { return now })
	got, err := svc.Create(context.Background(), "u1", task.CreateInput{Title: "  Preparar demo  "})
	if err != nil {
		t.Fatal(err)
	}
	if got.ID == "" || got.Title != "Preparar demo" || got.Description != "" || got.Completed {
		t.Fatalf("tarea = %+v", got)
	}
	if got.CreatedAt.Location() != time.UTC || got.CreatedAt.Nanosecond() != 123456000 {
		t.Fatalf("createdAt = %v, se esperaba UTC truncado a µs", got.CreatedAt)
	}
}

func TestCreateValidation(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	ctx := context.Background()
	cases := []struct {
		name, field string
		in          task.CreateInput
	}{
		{"vacío", "title", task.CreateInput{Title: ""}},
		{"en blanco", "title", task.CreateInput{Title: "   "}},
		{"largo", "title", task.CreateInput{Title: strings.Repeat("a", 121)}},
		{"descripción larga", "description", task.CreateInput{Title: "ok", Description: strings.Repeat("d", 1001)}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := svc.Create(ctx, "u1", c.in)
			if f := fieldOf(t, err); f != c.field {
				t.Fatalf("field = %s, se esperaba %s", f, c.field)
			}
		})
	}
	// Límites exactos (cuenta runas, no bytes).
	if _, err := svc.Create(ctx, "u1", task.CreateInput{Title: strings.Repeat("ñ", 120), Description: strings.Repeat("é", 1000)}); err != nil {
		t.Fatalf("límites exactos: %v", err)
	}
}

func TestListPagination(t *testing.T) {
	svc := task.NewService(store.NewMemory(), clock(time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)))
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		if _, err := svc.Create(ctx, "u1", task.CreateInput{Title: "t"}); err != nil {
			t.Fatal(err)
		}
	}
	first, err := svc.List(ctx, "u1", task.ListInput{})
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Items) != 20 || first.NextCursor == nil {
		t.Fatalf("primera página: %d items, cursor %v", len(first.Items), first.NextCursor)
	}
	for i := 1; i < len(first.Items); i++ {
		if !first.Items[i-1].CreatedAt.After(first.Items[i].CreatedAt) {
			t.Fatal("no está en orden createdAt desc")
		}
	}
	second, err := svc.List(ctx, "u1", task.ListInput{Cursor: *first.NextCursor})
	if err != nil {
		t.Fatal(err)
	}
	if len(second.Items) != 5 || second.NextCursor != nil {
		t.Fatalf("segunda página: %d items, cursor %v", len(second.Items), second.NextCursor)
	}
	seen := map[string]bool{}
	for _, it := range append(first.Items, second.Items...) {
		if seen[it.ID] {
			t.Fatalf("tarea repetida %s", it.ID)
		}
		seen[it.ID] = true
	}
}

func TestListLimit(t *testing.T) {
	svc := task.NewService(store.NewMemory(), clock(time.Now()))
	ctx := context.Background()
	for i := 0; i < 8; i++ {
		_, _ = svc.Create(ctx, "u1", task.CreateInput{Title: "t"})
	}
	five := 5
	p, err := svc.List(ctx, "u1", task.ListInput{Limit: &five})
	if err != nil || len(p.Items) != 5 || p.NextCursor == nil {
		t.Fatalf("limit 5: %v %d %v", err, len(p.Items), p.NextCursor)
	}
	for _, n := range []int{0, 51, -1} {
		n := n
		_, err := svc.List(ctx, "u1", task.ListInput{Limit: &n})
		if f := fieldOf(t, err); f != "limit" {
			t.Fatalf("limit %d: field %s", n, f)
		}
	}
	_, err = svc.List(ctx, "u1", task.ListInput{Cursor: "basura"})
	if f := fieldOf(t, err); f != "cursor" {
		t.Fatalf("cursor basura: field %s", f)
	}
}

func TestListEmptyAndIsolation(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	ctx := context.Background()
	_, _ = svc.Create(ctx, "a", task.CreateInput{Title: "de A"})
	p, err := svc.List(ctx, "b", task.ListInput{})
	if err != nil || p.Items == nil || len(p.Items) != 0 || p.NextCursor != nil {
		t.Fatalf("B ve %+v (%v)", p, err)
	}
}

// Tareas con el mismo createdAt: el desempate por ID evita repetir o perder
// tareas en el borde de la página (INV-4, REQ-05).
func TestListPaginationSameCreatedAt(t *testing.T) {
	fixed := time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)
	svc := task.NewService(store.NewMemory(), func() time.Time { return fixed })
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		if _, err := svc.Create(ctx, "u1", task.CreateInput{Title: "t"}); err != nil {
			t.Fatal(err)
		}
	}
	seen := map[string]bool{}
	in := task.ListInput{}
	for pages := 0; ; pages++ {
		if pages > 3 {
			t.Fatal("demasiadas páginas")
		}
		p, err := svc.List(ctx, "u1", in)
		if err != nil {
			t.Fatal(err)
		}
		for _, it := range p.Items {
			if seen[it.ID] {
				t.Fatalf("tarea repetida %s", it.ID)
			}
			seen[it.ID] = true
		}
		if p.NextCursor == nil {
			break
		}
		in.Cursor = *p.NextCursor
	}
	if len(seen) != 25 {
		t.Fatalf("se esperaban 25 tareas distintas, hay %d", len(seen))
	}
}

func TestUpdateToggle(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	ctx := context.Background()
	created, _ := svc.Create(ctx, "u1", task.CreateInput{Title: "t", Description: "d"})
	for _, v := range []bool{true, false} {
		got, err := svc.Update(ctx, "u1", created.ID, v)
		if err != nil {
			t.Fatal(err)
		}
		want := created
		want.Completed = v
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("update %v: %+v, se esperaba %+v", v, got, want)
		}
		p, _ := svc.List(ctx, "u1", task.ListInput{})
		if len(p.Items) != 1 || !reflect.DeepEqual(p.Items[0], want) {
			t.Fatalf("list tras update %v: %+v", v, p.Items)
		}
	}
}

func TestDelete(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	ctx := context.Background()
	keep, _ := svc.Create(ctx, "u1", task.CreateInput{Title: "queda"})
	gone, _ := svc.Create(ctx, "u1", task.CreateInput{Title: "se va"})
	if err := svc.Delete(ctx, "u1", gone.ID); err != nil {
		t.Fatal(err)
	}
	p, _ := svc.List(ctx, "u1", task.ListInput{})
	if len(p.Items) != 1 || p.Items[0].ID != keep.ID {
		t.Fatalf("list tras delete: %+v", p.Items)
	}
	if err := svc.Delete(ctx, "u1", gone.ID); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("delete repetido: %v", err)
	}
}

// INV-1: la tarea de otro usuario, una inexistente y un id inválido son 404.
func TestUpdateDeleteNotFound(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	ctx := context.Background()
	a, _ := svc.Create(ctx, "a", task.CreateInput{Title: "de A"})
	ids := []string{a.ID, "noexiste", "", ".", "..", "x/y", a.ID + "/z", "__name__", strings.Repeat("a", 129)}
	for _, id := range ids {
		if _, err := svc.Update(ctx, "b", id, true); !errors.Is(err, task.ErrNotFound) {
			t.Fatalf("update %q: %v", id, err)
		}
		if err := svc.Delete(ctx, "b", id); !errors.Is(err, task.ErrNotFound) {
			t.Fatalf("delete %q: %v", id, err)
		}
	}
	p, _ := svc.List(ctx, "a", task.ListInput{})
	if len(p.Items) != 1 || !reflect.DeepEqual(p.Items[0], a) {
		t.Fatalf("la tarea de A cambió: %+v", p.Items)
	}
}

// REQ-21: Create guarda searchTokens normalizados y sin repetidos.
func TestCreateSearchTokens(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	got, err := svc.Create(context.Background(), "u1", task.CreateInput{
		Title: "  Reunión con Equipo ", Description: "revisar la demo de la reunión",
	})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"reunion", "con", "equipo", "revisar", "la", "demo", "de"}
	if !reflect.DeepEqual(got.SearchTokens, want) {
		t.Fatalf("searchTokens = %v, se esperaba %v", got.SearchTokens, want)
	}
}

func titles(p task.Page) []string {
	out := []string{}
	for _, it := range p.Items {
		out = append(out, it.Title)
	}
	return out
}

// REQ-22, INV-5, INV-1: palabra completa, sin mayúsculas ni acentos, solo del uid.
func TestListSearch(t *testing.T) {
	svc := task.NewService(store.NewMemory(), clock(time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)))
	ctx := context.Background()
	_, _ = svc.Create(ctx, "a", task.CreateInput{Title: "Reunión con equipo"})
	_, _ = svc.Create(ctx, "a", task.CreateInput{Title: "Comprar pan"})
	_, _ = svc.Create(ctx, "b", task.CreateInput{Title: "Reunión semanal"})
	for _, q := range []string{"REUNION", "REUNIÓN", "reunion"} {
		p, err := svc.List(ctx, "a", task.ListInput{Query: q})
		if err != nil || !reflect.DeepEqual(titles(p), []string{"Reunión con equipo"}) {
			t.Fatalf("q=%s: %v (%v)", q, titles(p), err)
		}
	}
	p, err := svc.List(ctx, "a", task.ListInput{Query: "reun"})
	if err != nil || len(p.Items) != 0 || p.Items == nil || p.NextCursor != nil {
		t.Fatalf("subcadena: %+v (%v)", p, err)
	}
	p, _ = svc.List(ctx, "a", task.ListInput{})
	if len(p.Items) != 2 {
		t.Fatalf("sin q: %v", titles(p))
	}
	for _, q := range []string{"pan-dulce", "hola!", "dos palabras", strings.Repeat("a", 51)} {
		_, err := svc.List(ctx, "a", task.ListInput{Query: q})
		if f := fieldOf(t, err); f != "q" {
			t.Fatalf("q=%q: field %s", q, f)
		}
	}
}

// REQ-23, INV-4: con q, mismo cursor y limit+1; 20 + 5 sin repetidas ni ajenas.
func TestListSearchPagination(t *testing.T) {
	svc := task.NewService(store.NewMemory(), clock(time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)))
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		_, _ = svc.Create(ctx, "u1", task.CreateInput{Title: "Preparar demo"})
		_, _ = svc.Create(ctx, "u1", task.CreateInput{Title: "Otra cosa"})
	}
	first, err := svc.List(ctx, "u1", task.ListInput{Query: "demo"})
	if err != nil || len(first.Items) != 20 || first.NextCursor == nil {
		t.Fatalf("primera: %d %v (%v)", len(first.Items), first.NextCursor, err)
	}
	second, err := svc.List(ctx, "u1", task.ListInput{Query: "demo", Cursor: *first.NextCursor})
	if err != nil || len(second.Items) != 5 || second.NextCursor != nil {
		t.Fatalf("segunda: %d %v (%v)", len(second.Items), second.NextCursor, err)
	}
	seen := map[string]bool{}
	for _, it := range append(first.Items, second.Items...) {
		if seen[it.ID] || it.Title != "Preparar demo" {
			t.Fatalf("repetida o sin demo: %+v", it)
		}
		seen[it.ID] = true
	}
}
