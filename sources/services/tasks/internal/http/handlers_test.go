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

	httpapi "github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/http"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/store"
	"github.com/CrhistianHeredia/examen-gapsi/sources/services/tasks/internal/task"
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

// REQ-22, REQ-38: q filtra (falla si se vuelve a ignorar), los símbolos dan 400
// en q y la respuesta nunca incluye searchTokens.
func TestListSearch(t *testing.T) {
	h := newServer()
	for _, body := range []string{`{"title":"Reunión con equipo"}`, `{"title":"Comprar pan"}`} {
		if rec := do(t, h, "POST", "/tasks", "token-u1", body); rec.Code != 201 ||
			strings.Contains(strings.ToLower(rec.Body.String()), "searchtokens") {
			t.Fatalf("POST: %d %s", rec.Code, rec.Body)
		}
	}
	for _, q := range []string{"REUNION", "REUNI%C3%93N"} {
		rec := do(t, h, "GET", "/tasks?q="+q, "token-u1", "")
		var page struct {
			Items []task.Task `json:"items"`
		}
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &page) != nil {
			t.Fatalf("q=%s: %d %s", q, rec.Code, rec.Body)
		}
		if len(page.Items) != 1 || page.Items[0].Title != "Reunión con equipo" {
			t.Fatalf("q=%s: %s", q, rec.Body)
		}
		if strings.Contains(strings.ToLower(rec.Body.String()), "searchtokens") {
			t.Fatalf("la respuesta expone searchTokens: %s", rec.Body)
		}
	}
	if rec := do(t, h, "GET", "/tasks?q=reun", "token-u1", ""); !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("subcadena: %s", rec.Body)
	}
	if got := listTasks(t, h, "token-u1"); len(got) != 2 {
		t.Fatalf("sin q: %+v", got)
	}
	for _, q := range []string{"pan-dulce", "hola!", "dos%20palabras"} {
		rec := do(t, h, "GET", "/tasks?q="+q, "token-u1", "")
		p := decodeProblem(t, rec)
		if rec.Code != 400 || len(p.Errors) == 0 || p.Errors[0].Field != "q" {
			t.Fatalf("q=%s: %d %s", q, rec.Code, rec.Body)
		}
	}
}

func createTask(t *testing.T, h http.Handler, token string) task.Task {
	t.Helper()
	rec := do(t, h, "POST", "/tasks", token, `{"title":"Preparar demo","description":"d"}`)
	var got task.Task
	if rec.Code != 201 || json.Unmarshal(rec.Body.Bytes(), &got) != nil {
		t.Fatalf("POST: %d %s", rec.Code, rec.Body)
	}
	return got
}

func listTasks(t *testing.T, h http.Handler, token string) []task.Task {
	t.Helper()
	rec := do(t, h, "GET", "/tasks", token, "")
	var page struct {
		Items []task.Task `json:"items"`
	}
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &page) != nil {
		t.Fatalf("GET: %d %s", rec.Code, rec.Body)
	}
	return page.Items
}

func TestPatchToggle(t *testing.T) {
	h := newServer()
	created := createTask(t, h, "token-u1")
	for _, v := range []bool{true, false} {
		body := `{"completed":false}`
		if v {
			body = `{"completed":true}`
		}
		rec := do(t, h, "PATCH", "/tasks/"+created.ID, "token-u1", body)
		var got task.Task
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &got) != nil {
			t.Fatalf("PATCH %v: %d %s", v, rec.Code, rec.Body)
		}
		want := created
		want.Completed = v
		if !got.CreatedAt.Equal(want.CreatedAt) || got.ID != want.ID || got.Title != want.Title ||
			got.Description != want.Description || got.Completed != v {
			t.Fatalf("PATCH %v: %+v", v, got)
		}
		items := listTasks(t, h, "token-u1")
		if len(items) != 1 || items[0].Completed != v {
			t.Fatalf("GET tras PATCH %v: %+v", v, items)
		}
	}
}

func TestDeleteTask(t *testing.T) {
	h := newServer()
	created := createTask(t, h, "token-u1")
	rec := do(t, h, "DELETE", "/tasks/"+created.ID, "token-u1", "")
	if rec.Code != 204 || rec.Body.Len() != 0 {
		t.Fatalf("DELETE: %d %q", rec.Code, rec.Body)
	}
	if items := listTasks(t, h, "token-u1"); len(items) != 0 {
		t.Fatalf("la tarea sigue listada: %+v", items)
	}
	rec = do(t, h, "DELETE", "/tasks/"+created.ID, "token-u1", "")
	if rec.Code != 404 || decodeProblem(t, rec).Status != 404 {
		t.Fatalf("DELETE repetido: %d %s", rec.Code, rec.Body)
	}
}

func TestPatchDeleteNotFound(t *testing.T) {
	h := newServer()
	a := createTask(t, h, "token-a")
	for _, id := range []string{a.ID, "noexiste", "x%2Fy", "%2E%2E"} {
		for _, m := range []string{"PATCH", "DELETE"} {
			body := ""
			if m == "PATCH" {
				body = `{"completed":true}`
			}
			rec := do(t, h, m, "/tasks/"+id, "token-b", body)
			if rec.Code != 404 || decodeProblem(t, rec).Status != 404 {
				t.Fatalf("%s %s: %d %s", m, id, rec.Code, rec.Body)
			}
		}
	}
	items := listTasks(t, h, "token-a")
	if len(items) != 1 || items[0].Completed || items[0].ID != a.ID {
		t.Fatalf("la tarea de A cambió: %+v", items)
	}
}

func TestPatchBadRequests(t *testing.T) {
	h := newServer()
	created := createTask(t, h, "token-u1")
	cases := []struct{ name, body, field string }{
		{"sin completed", `{}`, "completed"},
		{"completed null", `{"completed":null}`, "completed"},
		{"campo extra", `{"completed":true,"title":"x"}`, ""},
		{"solo title", `{"title":"x"}`, ""},
		{"completed string", `{"completed":"si"}`, ""},
		{"json roto", `{`, ""},
		{"datos tras el json", `{"completed":true} basura`, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := do(t, h, "PATCH", "/tasks/"+created.ID, "token-u1", c.body)
			p := decodeProblem(t, rec)
			if rec.Code != 400 || p.Status != 400 {
				t.Fatalf("%d %s", rec.Code, rec.Body)
			}
			if c.field != "" && (len(p.Errors) == 0 || p.Errors[0].Field != c.field) {
				t.Fatalf("errors = %+v, se esperaba %s", p.Errors, c.field)
			}
		})
	}
	if items := listTasks(t, h, "token-u1"); items[0].Completed {
		t.Fatal("un PATCH inválido cambió la tarea")
	}
}

func TestPatchDeleteUnauthorized(t *testing.T) {
	h := newServer()
	created := createTask(t, h, "token-u1")
	for _, tok := range []string{"", "malo"} {
		for _, m := range []string{"PATCH", "DELETE"} {
			rec := do(t, h, m, "/tasks/"+created.ID, tok, `{"completed":true}`)
			if rec.Code != 401 || decodeProblem(t, rec).Status != 401 {
				t.Fatalf("%s token %q: %d %s", m, tok, rec.Code, rec.Body)
			}
		}
	}
	if items := listTasks(t, h, "token-u1"); len(items) != 1 || items[0].Completed {
		t.Fatalf("la tarea cambió sin token: %+v", items)
	}
}

func TestRequestLogPatternWithID(t *testing.T) {
	var buf bytes.Buffer
	h := httpapi.New(task.NewService(store.NewMemory(), nil), fakeVerifier{}, slog.New(slog.NewJSONHandler(&buf, nil)))
	do(t, h, "DELETE", "/tasks/abc", "token-u1", "")
	var line map[string]any
	if err := json.Unmarshal(buf.Bytes(), &line); err != nil {
		t.Fatal(err)
	}
	if line["route"] != "DELETE /tasks/{id}" || line["status"] != float64(404) {
		t.Fatalf("línea de log = %v", line)
	}
}
