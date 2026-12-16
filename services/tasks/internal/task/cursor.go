package task

import (
	"encoding/base64"
	"encoding/json"
	"time"
)

// Cursor identifica la última tarea de una página (AD-5). Viaja como
// base64url (sin relleno) de {"createdAt":"<RFC3339Nano>","id":"<docId>"}.
type Cursor struct {
	CreatedAt time.Time
	ID        string
}

type cursorJSON struct {
	CreatedAt string `json:"createdAt"`
	ID        string `json:"id"`
}

// EncodeCursor genera el cursor opaco de la tarea t.
func EncodeCursor(t Task) string {
	b, _ := json.Marshal(cursorJSON{
		CreatedAt: t.CreatedAt.UTC().Format(time.RFC3339Nano),
		ID:        t.ID,
	})
	return base64.RawURLEncoding.EncodeToString(b)
}

// DecodeCursor interpreta un cursor opaco. Devuelve *ValidationError si no se
// puede decodificar, no es JSON válido o le falta algún campo.
func DecodeCursor(s string) (*Cursor, error) {
	bad := invalid("cursor", "cursor inválido")
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, bad
	}
	var c cursorJSON
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, bad
	}
	if c.CreatedAt == "" || c.ID == "" {
		return nil, bad
	}
	ts, err := time.Parse(time.RFC3339Nano, c.CreatedAt)
	if err != nil {
		return nil, bad
	}
	return &Cursor{CreatedAt: ts.UTC(), ID: c.ID}, nil
}
