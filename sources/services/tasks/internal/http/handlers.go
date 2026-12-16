package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/auth"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
)

const maxBodyBytes = 64 << 10

// Handler expone /tasks con las mismas rutas y JSON que la API pública.
type Handler struct {
	svc    *task.Service
	logger *slog.Logger
}

// PATTERN: Factory — New arma el árbol de handlers (rutas + auth + log) a partir
// de dependencias inyectadas (servicio, verificador, logger); main no conoce los detalles.
func New(svc *task.Service, verifier auth.Verifier, logger *slog.Logger) http.Handler {
	if logger == nil {
		logger = slog.New(slog.NewJSONHandler(io.Discard, nil))
	}
	h := &Handler{svc: svc, logger: logger}
	protected := auth.Middleware(verifier, unauthorized)

	mux := http.NewServeMux()
	mux.Handle("GET /tasks", protected(http.HandlerFunc(h.list)))
	mux.Handle("POST /tasks", protected(http.HandlerFunc(h.create)))
	mux.Handle("PATCH /tasks/{id}", protected(http.HandlerFunc(h.update)))
	mux.Handle("DELETE /tasks/{id}", protected(http.HandlerFunc(h.delete)))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	return h.logRequests(mux)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	uid, _ := auth.UID(r.Context())
	q := r.URL.Query()
	in := task.ListInput{Cursor: q.Get("cursor"), Query: q.Get("q")}
	if raw := q.Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			writeProblem(w, r, http.StatusBadRequest, "La petición contiene campos inválidos",
				[]task.FieldError{{Field: "limit", Message: "debe ser un entero"}})
			return
		}
		in.Limit = &n
	}
	page, err := h.svc.List(r.Context(), uid, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

type createBody struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	uid, _ := auth.UID(r.Context())
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()
	var body createBody
	if err := dec.Decode(&body); err != nil || dec.Decode(&struct{}{}) != io.EOF {
		// El segundo Decode exige que no haya nada después del objeto JSON.
		writeProblem(w, r, http.StatusBadRequest, "El cuerpo no es un JSON válido para una tarea", nil)
		return
	}
	t, err := h.svc.Create(r.Context(), uid, task.CreateInput{Title: body.Title, Description: body.Description})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/tasks/"+t.ID)
	writeJSON(w, http.StatusCreated, t)
}

// updateBody es TaskUpdate: completed obligatorio (puntero para distinguir la
// ausencia de false) y sin campos extra.
type updateBody struct {
	Completed *bool `json:"completed"`
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	uid, _ := auth.UID(r.Context())
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()
	var body updateBody
	if err := dec.Decode(&body); err != nil || dec.Decode(&struct{}{}) != io.EOF {
		writeProblem(w, r, http.StatusBadRequest, "El cuerpo no es un JSON válido para actualizar una tarea", nil)
		return
	}
	if body.Completed == nil {
		writeProblem(w, r, http.StatusBadRequest, "La petición contiene campos inválidos",
			[]task.FieldError{{Field: "completed", Message: "es obligatorio"}})
		return
	}
	t, err := h.svc.Update(r.Context(), uid, r.PathValue("id"), *body.Completed)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, t)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	uid, _ := auth.UID(r.Context())
	if err := h.svc.Delete(r.Context(), uid, r.PathValue("id")); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// fail traduce errores del dominio a Problem Details.
func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ve *task.ValidationError
	if errors.As(err, &ve) {
		writeProblem(w, r, http.StatusBadRequest, ve.Detail, ve.Errors)
		return
	}
	if errors.Is(err, task.ErrNotFound) {
		// INV-1: misma respuesta para una tarea ajena y una inexistente.
		writeProblem(w, r, http.StatusNotFound, "La tarea no existe", nil)
		return
	}
	h.logger.ErrorContext(r.Context(), "error interno", "route", r.Pattern, "error", err.Error())
	writeProblem(w, r, http.StatusInternalServerError, "Error inesperado", nil)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

// logRequests escribe una línea JSON por petición, sin tokens ni cuerpos.
func (h *Handler) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		// r.Pattern lo fija el ServeMux ("GET /tasks"); con la ruta del patrón y
		// no la URL, /tasks/{id} cuenta como una sola ruta en las métricas.
		route := r.Pattern
		if route == "" {
			route = "sin ruta"
		}
		h.logger.InfoContext(r.Context(), "request",
			"method", r.Method,
			"route", route,
			"status", rec.status,
			"latency_ms", float64(time.Since(start).Microseconds())/1000,
			"trace", r.Header.Get("X-Cloud-Trace-Context"),
		)
	})
}
