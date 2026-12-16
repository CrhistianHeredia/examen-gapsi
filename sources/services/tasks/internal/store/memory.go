// Package store contiene las implementaciones de task.TaskRepository.
package store

import (
	"context"
	"crypto/rand"
	"slices"
	"sort"
	"sync"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

// PATTERN: Repository — implementación en memoria de task.TaskRepository con el
// mismo orden y cursor que Firestore; la usan los tests sin emulador.
type Memory struct {
	mu    sync.Mutex
	tasks map[string][]task.Task // uid -> tareas
}

// NewMemory crea un repositorio vacío en memoria.
func NewMemory() *Memory {
	return &Memory{tasks: map[string][]task.Task{}}
}

var _ task.TaskRepository = (*Memory)(nil)

const idAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

// newID imita los IDs automáticos de Firestore (20 caracteres alfanuméricos).
func newID() string {
	b := make([]byte, 20)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = idAlphabet[int(b[i])%len(idAlphabet)]
	}
	return string(b)
}

// Create guarda la tarea bajo uid con un ID nuevo.
func (m *Memory) Create(_ context.Context, uid string, t task.Task) (task.Task, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t.ID = newID()
	m.tasks[uid] = append(m.tasks[uid], t)
	return t, nil
}

// before indica si a va antes que b en orden createdAt desc, id desc.
func before(a, b task.Task) bool {
	if !a.CreatedAt.Equal(b.CreatedAt) {
		return a.CreatedAt.After(b.CreatedAt)
	}
	return a.ID > b.ID
}

// List devuelve hasta limit tareas de uid después de after; con word, solo las
// que tienen ese token (equivale a array-contains de Firestore).
func (m *Memory) List(_ context.Context, uid, word string, limit int, after *task.Cursor) ([]task.Task, bool, error) {
	m.mu.Lock()
	all := append([]task.Task(nil), m.tasks[uid]...)
	m.mu.Unlock()

	sort.Slice(all, func(i, j int) bool { return before(all[i], all[j]) })
	out := make([]task.Task, 0, limit+1)
	for _, t := range all {
		if after != nil && !before(task.Task{ID: after.ID, CreatedAt: after.CreatedAt}, t) {
			continue
		}
		if word != "" && !slices.Contains(t.SearchTokens, word) {
			continue
		}
		out = append(out, t)
		if len(out) == limit+1 {
			break
		}
	}
	if len(out) > limit {
		return out[:limit], true, nil
	}
	return out, false, nil
}

// Update fija completed en la tarea id de uid.
func (m *Memory) Update(_ context.Context, uid, id string, completed bool) (task.Task, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i, t := range m.tasks[uid] {
		if t.ID == id {
			m.tasks[uid][i].Completed = completed
			return m.tasks[uid][i], nil
		}
	}
	return task.Task{}, task.ErrNotFound
}

// Delete borra la tarea id de uid.
func (m *Memory) Delete(_ context.Context, uid, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := m.tasks[uid]
	for i, t := range list {
		if t.ID == id {
			m.tasks[uid] = append(list[:i:i], list[i+1:]...)
			return nil
		}
	}
	return task.ErrNotFound
}
