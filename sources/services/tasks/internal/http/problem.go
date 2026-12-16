// Package httpapi expone las rutas internas del servicio de tareas con net/http.
package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

// Problem es un error RFC 9457 (AD-7).
type Problem struct {
	Type     string            `json:"type"`
	Title    string            `json:"title"`
	Status   int               `json:"status"`
	Detail   string            `json:"detail,omitempty"`
	Instance string            `json:"instance,omitempty"`
	Errors   []task.FieldError `json:"errors,omitempty"`
}

// writeProblem responde en application/problem+json.
func writeProblem(w http.ResponseWriter, r *http.Request, status int, detail string, errs []task.FieldError) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(Problem{
		Type:     "about:blank",
		Title:    http.StatusText(status),
		Status:   status,
		Detail:   detail,
		Instance: r.URL.Path,
		Errors:   errs,
	})
}

func unauthorized(w http.ResponseWriter, r *http.Request, detail string) {
	writeProblem(w, r, http.StatusUnauthorized, detail, nil)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
