package store

import (
	"context"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"

	"github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/task"
)

// PATTERN: Repository — implementación de task.TaskRepository sobre Firestore;
// el dominio no importa el SDK y toda consulta queda en users/{uid}/tasks (INV-1).
type Firestore struct {
	client *firestore.Client
}

// NewFirestore crea el repositorio con un cliente ya construido (uno por instancia).
func NewFirestore(client *firestore.Client) *Firestore {
	return &Firestore{client: client}
}

var _ task.TaskRepository = (*Firestore)(nil)

// taskDoc es la forma del documento en Firestore.
type taskDoc struct {
	Title       string    `firestore:"title"`
	Description string    `firestore:"description"`
	Completed   bool      `firestore:"completed"`
	CreatedAt   time.Time `firestore:"createdAt"`
}

func (f *Firestore) tasks(uid string) *firestore.CollectionRef {
	return f.client.Collection("users").Doc(uid).Collection("tasks")
}

// Create guarda la tarea con un ID automático de Firestore (INV-6).
func (f *Firestore) Create(ctx context.Context, uid string, t task.Task) (task.Task, error) {
	ref := f.tasks(uid).NewDoc()
	_, err := ref.Create(ctx, taskDoc{
		Title:       t.Title,
		Description: t.Description,
		Completed:   t.Completed,
		CreatedAt:   t.CreatedAt,
	})
	if err != nil {
		return task.Task{}, err
	}
	t.ID = ref.ID
	return t, nil
}

// List pide limit+1 documentos en orden createdAt desc, __name__ desc para
// saber si hay página siguiente (AD-5).
func (f *Firestore) List(ctx context.Context, uid string, limit int, after *task.Cursor) ([]task.Task, bool, error) {
	q := f.tasks(uid).
		OrderBy("createdAt", firestore.Desc).
		OrderBy(firestore.DocumentID, firestore.Desc)
	if after != nil {
		q = q.StartAfter(after.CreatedAt, after.ID)
	}
	iter := q.Limit(limit + 1).Documents(ctx)
	defer iter.Stop()

	out := make([]task.Task, 0, limit+1)
	for {
		snap, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			return nil, false, err
		}
		var d taskDoc
		if err := snap.DataTo(&d); err != nil {
			return nil, false, err
		}
		out = append(out, task.Task{
			ID:          snap.Ref.ID,
			Title:       d.Title,
			Description: d.Description,
			Completed:   d.Completed,
			CreatedAt:   d.CreatedAt.UTC(),
		})
	}
	if len(out) > limit {
		return out[:limit], true, nil
	}
	return out, false, nil
}
