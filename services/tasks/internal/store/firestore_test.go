package store_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/task"
)

// Pruebas de integración contra el emulador de Firestore. Se omiten si no
// está definida FIRESTORE_EMULATOR_HOST.
func newEmulatorService(t *testing.T) (*task.Service, string) {
	t.Helper()
	if os.Getenv("FIRESTORE_EMULATOR_HOST") == "" {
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
	return task.NewService(store.NewFirestore(client), nil), prefix
}

func TestFirestorePagination(t *testing.T) {
	svc, uid := newEmulatorService(t)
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
	svc, prefix := newEmulatorService(t)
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
