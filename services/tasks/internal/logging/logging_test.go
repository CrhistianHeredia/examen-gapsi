package logging

import (
	"bytes"
	"encoding/json"
	"testing"
)

func TestCloudLoggingFields(t *testing.T) {
	var buf bytes.Buffer
	l := New(&buf)
	cases := []struct {
		log  func(string, ...any)
		want string
	}{
		{l.Info, "INFO"}, {l.Warn, "WARNING"}, {l.Error, "ERROR"},
	}
	for _, c := range cases {
		buf.Reset()
		c.log("hola", "route", "GET /tasks")
		var m map[string]any
		if err := json.Unmarshal(buf.Bytes(), &m); err != nil {
			t.Fatal(err)
		}
		if m["severity"] != c.want || m["message"] != "hola" || m["route"] != "GET /tasks" {
			t.Fatalf("línea = %v, se esperaba severity %s", m, c.want)
		}
		if _, ok := m["level"]; ok {
			t.Fatalf("no debe quedar el campo level: %v", m)
		}
	}
}
