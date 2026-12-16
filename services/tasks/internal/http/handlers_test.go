package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	httpapi "github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/http"
	"github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/services/tasks/internal/task"
)

// fakeVerifier acepta tokens "token-<uid>".
type fakeVerifier struct{}

func (fakeVerifier) Verify(_ context.Context, tok string) (string, error) {
	if uid, ok := strings.CutPrefix(tok, "token-"); ok && uid != "" {
		return uid, nil
	}
	return "", errors.New("token inválido")
}

func newServer() http.Handler {
	return httpapi.New(task.NewService(store.NewMemory(), nil), fakeVerifier{}, nil)
}

func do(t *testing.T, h http.Handler, method, target, token, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

type problem struct {
	Status int               `json:"status"`
	Errors []task.FieldError `json:"errors"`
}

func decodeProblem(t *testing.T, rec *httptest.ResponseRecorder) problem {
	t.Helper()
	if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
		t.Fatalf("Content-Type = %q", ct)
	}
	var p problem
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestUnauthorized(t *testing.T) {
	h := newServer()
	for _, tok := range []string{"", "malo"} {
		rec := do(t, h, "GET", "/tasks", tok, "")
		if rec.Code != 401 || decodeProblem(t, rec).Status != 401 {
			t.Fatalf("token %q: %d %s", tok, rec.Code, rec.Body)
		}
	}
	for _, header := range []string{"Basic token-u1", "Bearer token-u1 extra"} {
		req := httptest.NewRequest("POST", "/tasks", strings.NewReader(`{"title":"x"}`))
		req.Header.Set("Authorization", header)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != 401 {
			t.Fatalf("%q: %d", header, rec.Code)
		}
	}
}

func TestRequestLogUsesPattern(t *testing.T) {
	var buf bytes.Buffer
	h := httpapi.New(task.NewService(store.NewMemory(), nil), fakeVerifier{}, slog.New(slog.NewJSONHandler(&buf, nil)))
	do(t, h, "GET", "/tasks?limit=5", "token-u1", "")
	var line map[string]any
	if err := json.Unmarshal(buf.Bytes(), &line); err != nil {
		t.Fatal(err)
	}
	if line["route"] != "GET /tasks" || line["status"] != float64(200) {
		t.Fatalf("línea de log = %v", line)
	}
	if strings.Contains(buf.String(), "token-u1") {
		t.Fatal("el log no debe contener el token")
	}
}

func TestCreateAndList(t *testing.T) {
	h := newServer()
	rec := do(t, h, "POST", "/tasks", "token-u1", `{"title":"Preparar demo"}`)
	if rec.Code != 201 {
		t.Fatalf("POST: %d %s", rec.Code, rec.Body)
	}
	var got map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &got)
	if got["id"] == "" || got["description"] != "" || got["completed"] != false || got["title"] != "Preparar demo" {
		t.Fatalf("body = %v", got)
	}
	if !strings.HasSuffix(got["createdAt"].(string), "Z") {
		t.Fatalf("createdAt no es UTC: %v", got["createdAt"])
	}
	if loc := rec.Header().Get("Location"); loc != "/tasks/"+got["id"].(string) {
		t.Fatalf("Location = %q", loc)
	}

	rec = do(t, h, "GET", "/tasks", "token-u1", "")
	var page struct {
		Items      []task.Task `json:"items"`
		NextCursor *string     `json:"nextCursor"`
	}
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &page) != nil {
		t.Fatalf("GET: %d %s", rec.Code, rec.Body)
	}
	if len(page.Items) != 1 || page.Items[0].ID != got["id"] || page.NextCursor != nil {
		t.Fatalf("page = %+v", page)
	}
	if !strings.Contains(rec.Body.String(), `"nextCursor":null`) {
		t.Fatalf("nextCursor debe serializarse como null: %s", rec.Body)
	}

	// INV-1: otro usuario no ve la tarea.
	rec = do(t, h, "GET", "/tasks", "token-u2", "")
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("u2 ve: %s", rec.Body)
	}
}

func TestBadRequests(t *testing.T) {
	h := newServer()
	cases := []struct {
		name, method, target, body, field string
	}{
		{"cursor basura", "GET", "/tasks?cursor=basura", "", "cursor"},
		{"limit 51", "GET", "/tasks?limit=51", "", "limit"},
		{"limit no numérico", "GET", "/tasks?limit=abc", "", "limit"},
		{"título en blanco", "POST", "/tasks", `{"title":"   "}`, "title"},
		{"sin título", "POST", "/tasks", `{}`, "title"},
		{"campo extra", "POST", "/tasks", `{"title":"x","uid":"otro"}`, ""},
		{"json roto", "POST", "/tasks", `{`, ""},
		{"datos tras el json", "POST", "/tasks", `{"title":"x"} basura`, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := do(t, h, c.method, c.target, "token-u1", c.body)
			p := decodeProblem(t, rec)
			if rec.Code != 400 || p.Status != 400 {
				t.Fatalf("%d %s", rec.Code, rec.Body)
			}
			if c.field != "" && (len(p.Errors) == 0 || p.Errors[0].Field != c.field) {
				t.Fatalf("errors = %+v, se esperaba %s", p.Errors, c.field)
			}
		})
	}
}
