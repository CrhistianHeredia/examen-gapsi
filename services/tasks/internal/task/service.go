package task

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"
)

// Límites de negocio (INV-4 y reglas de dominio de la tarea).
const (
	DefaultLimit   = 20
	MaxLimit       = 50
	MaxTitle       = 120
	MaxDescription = 1000
)

// CreateInput son los datos que envía el usuario al crear una tarea.
type CreateInput struct {
	Title       string
	Description string
}

// ListInput son los parámetros de paginación. Limit nil significa DefaultLimit.
type ListInput struct {
	Limit  *int
	Cursor string
}

// Service aplica las reglas de negocio de las tareas (AD-3, AD-5).
type Service struct {
	repo TaskRepository
	now  func() time.Time
}

// PATTERN: Dependency Injection — el servicio recibe el repositorio (interfaz) y
// el reloj desde fuera, así los tests usan memoria y un reloj fijo.
func NewService(repo TaskRepository, now func() time.Time) *Service {
	if now == nil {
		now = time.Now
	}
	return &Service{repo: repo, now: now}
}

// Create valida y guarda una tarea nueva de uid. El ID lo asigna el
// repositorio y createdAt el servicio, en UTC (INV-6).
func (s *Service) Create(ctx context.Context, uid string, in CreateInput) (Task, error) {
	title := strings.TrimSpace(in.Title)
	if n := utf8.RuneCountInString(title); n < 1 || n > MaxTitle {
		return Task{}, invalid("title", "debe tener entre 1 y 120 caracteres")
	}
	if utf8.RuneCountInString(in.Description) > MaxDescription {
		return Task{}, invalid("description", "debe tener como máximo 1000 caracteres")
	}
	t := Task{
		Title:       title,
		Description: in.Description,
		Completed:   false,
		// Firestore guarda microsegundos: truncar hace que el cursor coincida
		// exactamente con el valor almacenado.
		CreatedAt: s.now().UTC().Truncate(time.Microsecond),
	}
	return s.repo.Create(ctx, uid, t)
}

// List devuelve una página de tareas de uid en orden createdAt desc (INV-4).
func (s *Service) List(ctx context.Context, uid string, in ListInput) (Page, error) {
	limit := DefaultLimit
	if in.Limit != nil {
		limit = *in.Limit
	}
	if limit < 1 || limit > MaxLimit {
		return Page{}, invalid("limit", "debe estar entre 1 y 50")
	}
	var after *Cursor
	if in.Cursor != "" {
		c, err := DecodeCursor(in.Cursor)
		if err != nil {
			return Page{}, err
		}
		after = c
	}
	items, hasMore, err := s.repo.List(ctx, uid, limit, after)
	if err != nil {
		return Page{}, err
	}
	if items == nil {
		items = []Task{}
	}
	page := Page{Items: items}
	if hasMore && len(items) > 0 {
		next := EncodeCursor(items[len(items)-1])
		page.NextCursor = &next
	}
	return page, nil
}
