package task

import (
	"encoding/base64"
	"errors"
	"testing"
	"time"
)

func TestCursorRoundTrip(t *testing.T) {
	ts := time.Date(2026, 12, 16, 15, 4, 5, 123456000, time.UTC)
	c, err := DecodeCursor(EncodeCursor(Task{ID: "abc", CreatedAt: ts}))
	if err != nil {
		t.Fatalf("DecodeCursor: %v", err)
	}
	if c.ID != "abc" || !c.CreatedAt.Equal(ts) {
		t.Fatalf("cursor = %+v", c)
	}
}

func TestDecodeCursorInvalid(t *testing.T) {
	enc := base64.RawURLEncoding.EncodeToString
	cases := map[string]string{
		"basura":     "basura!!",
		"no json":    enc([]byte("hola")),
		"sin id":     enc([]byte(`{"createdAt":"2026-12-16T15:04:05Z"}`)),
		"sin fecha":  enc([]byte(`{"id":"x"}`)),
		"fecha mala": enc([]byte(`{"createdAt":"ayer","id":"x"}`)),
		"base64 std": "eyJpZCI6IngifQ==",
		"id con /":   enc([]byte(`{"createdAt":"2026-12-16T15:04:05Z","id":"a/b"}`)),
		"id ..":      enc([]byte(`{"createdAt":"2026-12-16T15:04:05Z","id":".."}`)),
		"id __x__":   enc([]byte(`{"createdAt":"2026-12-16T15:04:05Z","id":"__name__"}`)),
	}
	for name, in := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := DecodeCursor(in)
			var ve *ValidationError
			if !errors.As(err, &ve) || ve.Errors[0].Field != "cursor" {
				t.Fatalf("err = %v, se esperaba ValidationError en cursor", err)
			}
		})
	}
}
