package dbtool_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/dbtool"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

func TestBadUID(t *testing.T) {
	svc := task.NewService(store.NewMemory(), nil)
	for _, uid := range []string{"", "  ", "a/b", "..", "."} {
		if _, err := dbtool.Seed(context.Background(), svc, uid); !errors.Is(err, dbtool.ErrBadUID) {
			t.Fatalf("Seed(%q): %v", uid, err)
		}
		if _, err := dbtool.Cleanup(context.Background(), nil, uid); !errors.Is(err, dbtool.ErrBadUID) {
			t.Fatalf("Cleanup(%q): %v", uid, err)
		}
	}
}

func TestStrictClock(t *testing.T) {
	fixed := time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)
	c := dbtool.StrictClock(func() time.Time { return fixed })
	a, b := c(), c()
	if !b.After(a) {
		t.Fatalf("%v no es posterior a %v", b, a)
	}
}

// La semilla en memoria deja tareas buscables por sus palabras.
func TestSeedMemorySearchable(t *testing.T) {
	svc := task.NewService(store.NewMemory(), dbtool.StrictClock(time.Now))
	ctx := context.Background()
	n, err := dbtool.Seed(ctx, svc, "u1")
	if err != nil || n != len(dbtool.SampleTasks) || n < 20 {
		t.Fatalf("Seed: %d %v", n, err)
	}
	p, err := svc.List(ctx, "u1", task.ListInput{Query: "REUNIÓN"})
	if err != nil || len(p.Items) < 2 {
		t.Fatalf("q=REUNIÓN: %+v (%v)", p.Items, err)
	}
}

// REQ-15, REQ-39 contra el emulador: sembrar dos uid, limpiar uno, el otro intacto.
func TestSeedCleanupEmulator(t *testing.T) {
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
	defer client.Close()
	svc := task.NewService(store.NewFirestore(client), dbtool.StrictClock(time.Now))
	prefix := fmt.Sprintf("dbtool-%d", time.Now().UnixNano())
	a, b := prefix+"-a", prefix+"-b"
	for _, uid := range []string{a, b} {
		if n, err := dbtool.Seed(ctx, svc, uid); err != nil || n != len(dbtool.SampleTasks) {
			t.Fatalf("Seed %s: %d %v", uid, n, err)
		}
	}
	p, err := svc.List(ctx, a, task.ListInput{Query: "reunion"})
	if err != nil || len(p.Items) < 2 {
		t.Fatalf("búsqueda en la semilla: %+v (%v)", p.Items, err)
	}
	limit := 50
	if p, _ := svc.List(ctx, a, task.ListInput{Limit: &limit}); len(p.Items) != len(dbtool.SampleTasks) {
		t.Fatalf("semilla de A: %d tareas", len(p.Items))
	}

	n, err := dbtool.Cleanup(ctx, client, a)
	if err != nil || n != len(dbtool.SampleTasks) {
		t.Fatalf("Cleanup: %d %v", n, err)
	}
	if p, err := svc.List(ctx, a, task.ListInput{}); err != nil || len(p.Items) != 0 {
		t.Fatalf("A tras limpiar: %d (%v)", len(p.Items), err)
	}
	if p, _ := svc.List(ctx, b, task.ListInput{Limit: &limit}); len(p.Items) != len(dbtool.SampleTasks) {
		t.Fatalf("B cambió: %d tareas", len(p.Items))
	}
	if n, err := dbtool.Cleanup(ctx, client, a); err != nil || n != 0 {
		t.Fatalf("Cleanup repetido: %d %v", n, err)
	}
	_, _ = dbtool.Cleanup(ctx, client, b)
}
