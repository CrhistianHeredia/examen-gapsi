// Package task contiene el dominio de tareas: entidad, reglas de negocio,
// cursor de paginación y el puerto de persistencia (TaskRepository).
// No conoce HTTP ni Firestore.
package task

import (
	"context"
	"errors"
	"time"
)

// ErrNotFound indica que la tarea no existe entre las del usuario. Una tarea
// ajena es indistinguible de una inexistente (INV-1): ambas son 404.
var ErrNotFound = errors.New("tarea no encontrada")

// Task es una tarea de un usuario (users/{uid}/tasks/{id}).
type Task struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Completed   bool      `json:"completed"`
	CreatedAt   time.Time `json:"createdAt"`
	// SearchTokens son las palabras normalizadas de título y descripción
	// (AD-6). Solo se persisten; nunca salen en la API.
	SearchTokens []string `json:"-"`
}

// Page es una página de tareas. NextCursor es nil en la última página.
type Page struct {
	Items      []Task  `json:"items"`
	NextCursor *string `json:"nextCursor"`
}

// PATTERN: Repository — el dominio depende de esta interfaz y no de Firestore;
// hay una implementación Firestore (producción) y otra en memoria (tests).
type TaskRepository interface {
	// Create guarda la tarea en users/{uid}/tasks y devuelve la tarea con el
	// ID asignado por el almacenamiento.
	Create(ctx context.Context, uid string, t Task) (Task, error)
	// List devuelve hasta limit tareas de uid en orden createdAt desc, id desc,
	// empezando después de after (si no es nil). Si word no está vacío, solo
	// las que tienen word entre sus SearchTokens. hasMore indica si existe al
	// menos una tarea más después de la última devuelta.
	List(ctx context.Context, uid, word string, limit int, after *Cursor) (items []Task, hasMore bool, err error)
	// Update fija completed en la tarea id de uid y devuelve la tarea completa.
	// Devuelve ErrNotFound si no existe en users/{uid}/tasks.
	Update(ctx context.Context, uid, id string, completed bool) (Task, error)
	// Delete borra la tarea id de uid. Devuelve ErrNotFound si no existe.
	Delete(ctx context.Context, uid, id string) error
}

// FieldError describe un error de validación de un campo.
type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

// ValidationError es un error de reglas de negocio que se traduce a 400.
type ValidationError struct {
	Detail string
	Errors []FieldError
}

func (e *ValidationError) Error() string { return e.Detail }

func invalid(field, message string) *ValidationError {
	return &ValidationError{
		Detail: "La petición contiene campos inválidos",
		Errors: []FieldError{{Field: field, Message: message}},
	}
}
