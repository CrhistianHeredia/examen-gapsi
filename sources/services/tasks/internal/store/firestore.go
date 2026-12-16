package store

import (
	"context"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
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
	// SearchTokens se consulta con array-contains (AD-6).
	SearchTokens []string `firestore:"searchTokens"`
}

func (f *Firestore) tasks(uid string) *firestore.CollectionRef {
	return f.client.Collection("users").Doc(uid).Collection("tasks")
}

// Create guarda la tarea con un ID automático de Firestore (INV-6).
func (f *Firestore) Create(ctx context.Context, uid string, t task.Task) (task.Task, error) {
	ref := f.tasks(uid).NewDoc()
	_, err := ref.Create(ctx, taskDoc{
		Title:        t.Title,
		Description:  t.Description,
		Completed:    t.Completed,
		CreatedAt:    t.CreatedAt,
		SearchTokens: t.SearchTokens,
	})
	if err != nil {
		return task.Task{}, err
	}
	t.ID = ref.ID
	return t, nil
}

// List pide limit+1 documentos en orden createdAt desc, __name__ desc para
// saber si hay página siguiente (AD-5). Con word añade array-contains sobre
// searchTokens; usa el índice compuesto de scripts-db/firestore.indexes.json (AD-6).
func (f *Firestore) List(ctx context.Context, uid, word string, limit int, after *task.Cursor) ([]task.Task, bool, error) {
	q := f.tasks(uid).Query
	if word != "" {
		q = q.Where("searchTokens", "array-contains", word)
	}
	q = q.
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
		t, err := toTask(snap)
		if err != nil {
			return nil, false, err
		}
		out = append(out, t)
	}
	if len(out) > limit {
		return out[:limit], true, nil
	}
	return out, false, nil
}

func toTask(snap *firestore.DocumentSnapshot) (task.Task, error) {
	var d taskDoc
	if err := snap.DataTo(&d); err != nil {
		return task.Task{}, err
	}
	return task.Task{
		ID:           snap.Ref.ID,
		Title:        d.Title,
		Description:  d.Description,
		Completed:    d.Completed,
		CreatedAt:    d.CreatedAt.UTC(),
		SearchTokens: d.SearchTokens,
	}, nil
}

// notFound traduce el NotFound de Firestore al error del dominio.
func notFound(err error) error {
	if status.Code(err) == codes.NotFound {
		return task.ErrNotFound
	}
	return err
}

// Update lee y actualiza completed en una transacción: un solo viaje coherente
// que devuelve la tarea completa sin volver a leerla.
func (f *Firestore) Update(ctx context.Context, uid, id string, completed bool) (task.Task, error) {
	ref := f.tasks(uid).Doc(id)
	var out task.Task
	err := f.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := tx.Get(ref)
		if err != nil {
			return err
		}
		t, err := toTask(snap)
		if err != nil {
			return err
		}
		if err := tx.Update(ref, []firestore.Update{{Path: "completed", Value: completed}}); err != nil {
			return err
		}
		t.Completed = completed
		out = t
		return nil
	})
	if err != nil {
		return task.Task{}, notFound(err)
	}
	return out, nil
}

// Delete exige que el documento exista (firestore.Exists): sin la precondición,
// borrar uno inexistente no falla y no se podría responder 404.
func (f *Firestore) Delete(ctx context.Context, uid, id string) error {
	_, err := f.tasks(uid).Doc(id).Delete(ctx, firestore.Exists)
	return notFound(err)
}
