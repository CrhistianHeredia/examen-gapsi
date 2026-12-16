package store_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

// Pruebas de integración contra el emulador de Firestore. En local se omiten si
// no está definida FIRESTORE_EMULATOR_HOST; en CI (CI=true) eso es un fallo,
// para que la integración nunca pase en falso.
func newEmulatorService(t *testing.T, now func() time.Time) (*task.Service, string) {
	t.Helper()
	if os.Getenv("FIRESTORE_EMULATOR_HOST") == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("CI sin FIRESTORE_EMULATOR_HOST: corre los tests con firebase emulators:exec")
		}
		t.Skip("FIRESTORE_EMULATOR_HOST no definida: se omite la integración con Firestore")
	}
	ctx := context.Background()
	client, err := firestore.NewClient(ctx, "demo-task-manager")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { client.Close() })
	// uid único por prueba para no depender del estado del emulador.
	prefix := fmt.Sprintf("it-%d", time.Now().UnixNano())
	return task.NewService(store.NewFirestore(client), now), prefix
}

func TestFirestoreCreate(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	got, err := svc.Create(ctx, uid, task.CreateInput{Title: "Preparar demo"})
	if err != nil {
		t.Fatal(err)
	}
	// ID automático de Firestore (20 caracteres) y createdAt UTC (REQ-02, INV-6).
	if len(got.ID) != 20 || got.Completed || got.Description != "" || got.Title != "Preparar demo" {
		t.Fatalf("tarea = %+v", got)
	}
	if got.CreatedAt.Location() != time.UTC || time.Since(got.CreatedAt) > time.Minute {
		t.Fatalf("createdAt = %v", got.CreatedAt)
	}
	p, err := svc.List(ctx, uid, task.ListInput{})
	if err != nil || len(p.Items) != 1 || p.Items[0].ID != got.ID || !p.Items[0].CreatedAt.Equal(got.CreatedAt) {
		t.Fatalf("list = %+v (%v)", p, err)
	}
}

func TestFirestorePaginationSameCreatedAt(t *testing.T) {
	fixed := time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)
	svc, uid := newEmulatorService(t, func() time.Time { return fixed })
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		if _, err := svc.Create(ctx, uid, task.CreateInput{Title: "t"}); err != nil {
			t.Fatal(err)
		}
	}
	seen := map[string]bool{}
	in := task.ListInput{}
	for pages := 0; ; pages++ {
		if pages > 3 {
			t.Fatal("demasiadas páginas")
		}
		p, err := svc.List(ctx, uid, in)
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

func TestFirestorePagination(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		if _, err := svc.Create(ctx, uid, task.CreateInput{Title: fmt.Sprintf("t%02d", i)}); err != nil {
			t.Fatal(err)
		}
	}
	first, err := svc.List(ctx, uid, task.ListInput{})
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Items) != 20 || first.NextCursor == nil {
		t.Fatalf("primera página: %d items, cursor %v", len(first.Items), first.NextCursor)
	}
	if first.Items[0].Title != "t24" {
		t.Fatalf("la más nueva debe ir primero, llegó %q", first.Items[0].Title)
	}
	second, err := svc.List(ctx, uid, task.ListInput{Cursor: *first.NextCursor})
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
	if len(seen) != 25 {
		t.Fatalf("se esperaban 25 tareas distintas, hay %d", len(seen))
	}

	five := 5
	p, err := svc.List(ctx, uid, task.ListInput{Limit: &five})
	if err != nil || len(p.Items) != 5 || p.NextCursor == nil {
		t.Fatalf("limit 5: %v %d %v", err, len(p.Items), p.NextCursor)
	}
}

func TestFirestoreIsolation(t *testing.T) {
	svc, prefix := newEmulatorService(t, nil)
	ctx := context.Background()
	a, b := prefix+"-a", prefix+"-b"
	if _, err := svc.Create(ctx, a, task.CreateInput{Title: "de A"}); err != nil {
		t.Fatal(err)
	}
	p, err := svc.List(ctx, b, task.ListInput{})
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Items) != 0 {
		t.Fatalf("B ve %d tareas de A", len(p.Items))
	}
}

func TestFirestoreUpdate(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	created, err := svc.Create(ctx, uid, task.CreateInput{Title: "t", Description: "d"})
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range []bool{true, false} {
		got, err := svc.Update(ctx, uid, created.ID, v)
		if err != nil {
			t.Fatal(err)
		}
		want := created
		want.Completed = v
		if got.ID != want.ID || got.Title != want.Title || got.Description != want.Description ||
			got.Completed != v || !got.CreatedAt.Equal(want.CreatedAt) {
			t.Fatalf("update %v: %+v", v, got)
		}
		p, err := svc.List(ctx, uid, task.ListInput{})
		if err != nil || len(p.Items) != 1 || p.Items[0].Completed != v {
			t.Fatalf("list tras update %v: %+v (%v)", v, p.Items, err)
		}
	}
}

func TestFirestoreDelete(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	created, err := svc.Create(ctx, uid, task.CreateInput{Title: "t"})
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.Delete(ctx, uid, created.ID); err != nil {
		t.Fatal(err)
	}
	p, err := svc.List(ctx, uid, task.ListInput{})
	if err != nil || len(p.Items) != 0 {
		t.Fatalf("list tras delete: %+v (%v)", p.Items, err)
	}
	if err := svc.Delete(ctx, uid, created.ID); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("delete repetido: %v", err)
	}
	if _, err := svc.Update(ctx, uid, "noexiste", true); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("update inexistente: %v", err)
	}
}

// INV-1: B no puede modificar ni borrar la tarea de A, y A la conserva intacta.
func TestFirestoreUpdateDeleteOtherUser(t *testing.T) {
	svc, prefix := newEmulatorService(t, nil)
	ctx := context.Background()
	a, b := prefix+"-a", prefix+"-b"
	created, err := svc.Create(ctx, a, task.CreateInput{Title: "de A"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Update(ctx, b, created.ID, true); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("update de B: %v", err)
	}
	if err := svc.Delete(ctx, b, created.ID); !errors.Is(err, task.ErrNotFound) {
		t.Fatalf("delete de B: %v", err)
	}
	p, err := svc.List(ctx, a, task.ListInput{})
	if err != nil || len(p.Items) != 1 || p.Items[0].ID != created.ID || p.Items[0].Completed {
		t.Fatalf("la tarea de A cambió: %+v (%v)", p.Items, err)
	}
	// Tampoco aparece un documento "fantasma" en la colección de B.
	if p, _ := svc.List(ctx, b, task.ListInput{}); len(p.Items) != 0 {
		t.Fatalf("B tiene tareas: %+v", p.Items)
	}
}

func titlesOf(p task.Page) []string {
	out := []string{}
	for _, it := range p.Items {
		out = append(out, it.Title)
	}
	return out
}

// REQ-21: el documento guardado tiene searchTokens normalizados.
func TestFirestoreSearchTokensStored(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	created, err := svc.Create(ctx, uid, task.CreateInput{Title: "Reunión con Equipo", Description: "revisar la demo de la reunión"})
	if err != nil {
		t.Fatal(err)
	}
	client, err := firestore.NewClient(ctx, "demo-task-manager")
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	snap, err := client.Collection("users").Doc(uid).Collection("tasks").Doc(created.ID).Get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	got, err := snap.DataAt("searchTokens")
	if err != nil {
		t.Fatal(err)
	}
	want := []any{"reunion", "con", "equipo", "revisar", "la", "demo", "de"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("searchTokens = %v, se esperaba %v", got, want)
	}
}

// REQ-22, INV-5, INV-1: búsqueda por palabra completa, solo del uid.
func TestFirestoreSearch(t *testing.T) {
	svc, prefix := newEmulatorService(t, nil)
	ctx := context.Background()
	a, b := prefix+"-a", prefix+"-b"
	for _, c := range []struct{ uid, title string }{{a, "Reunión con equipo"}, {a, "Comprar pan"}, {b, "Reunión semanal"}} {
		if _, err := svc.Create(ctx, c.uid, task.CreateInput{Title: c.title}); err != nil {
			t.Fatal(err)
		}
	}
	for _, q := range []string{"REUNION", "REUNIÓN"} {
		p, err := svc.List(ctx, a, task.ListInput{Query: q})
		if err != nil || !reflect.DeepEqual(titlesOf(p), []string{"Reunión con equipo"}) {
			t.Fatalf("q=%s: %v (%v)", q, titlesOf(p), err)
		}
	}
	if p, err := svc.List(ctx, a, task.ListInput{Query: "reun"}); err != nil || len(p.Items) != 0 {
		t.Fatalf("subcadena: %v (%v)", titlesOf(p), err)
	}
	if p, err := svc.List(ctx, a, task.ListInput{}); err != nil || len(p.Items) != 2 {
		t.Fatalf("sin q: %v (%v)", titlesOf(p), err)
	}
}

// REQ-23, INV-4: 25 con "demo" + otras sin ella → 20 + 5 con el mismo cursor.
func TestFirestoreSearchPagination(t *testing.T) {
	svc, uid := newEmulatorService(t, nil)
	ctx := context.Background()
	for i := 0; i < 25; i++ {
		if _, err := svc.Create(ctx, uid, task.CreateInput{Title: fmt.Sprintf("demo %02d", i)}); err != nil {
			t.Fatal(err)
		}
		if _, err := svc.Create(ctx, uid, task.CreateInput{Title: fmt.Sprintf("otra %02d", i)}); err != nil {
			t.Fatal(err)
		}
	}
	first, err := svc.List(ctx, uid, task.ListInput{Query: "demo"})
	if err != nil || len(first.Items) != 20 || first.NextCursor == nil {
		t.Fatalf("primera: %d %v (%v)", len(first.Items), first.NextCursor, err)
	}
	if first.Items[0].Title != "demo 24" {
		t.Fatalf("la más nueva debe ir primero, llegó %q", first.Items[0].Title)
	}
	second, err := svc.List(ctx, uid, task.ListInput{Query: "demo", Cursor: *first.NextCursor})
	if err != nil || len(second.Items) != 5 || second.NextCursor != nil {
		t.Fatalf("segunda: %d %v (%v)", len(second.Items), second.NextCursor, err)
	}
	seen := map[string]bool{}
	for _, it := range append(first.Items, second.Items...) {
		if seen[it.ID] || !strings.HasPrefix(it.Title, "demo ") {
			t.Fatalf("repetida o sin demo: %+v", it)
		}
		seen[it.ID] = true
	}
}
