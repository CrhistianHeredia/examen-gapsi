// Package auth verifica el ID token de Firebase en cada petición (AD-1).
package auth

import (
	"context"
	"net/http"
	"strings"

	fbauth "firebase.google.com/go/v4/auth"
)

// Verifier verifica un ID token y devuelve el uid del usuario.
type Verifier interface {
	Verify(ctx context.Context, idToken string) (uid string, err error)
}

// FirebaseVerifier verifica con el Admin SDK de Firebase (firma contra llaves
// públicas cacheadas; respeta FIREBASE_AUTH_EMULATOR_HOST en local).
type FirebaseVerifier struct {
	client *fbauth.Client
}

// NewFirebaseVerifier envuelve un cliente de Firebase Auth ya construido.
func NewFirebaseVerifier(client *fbauth.Client) *FirebaseVerifier {
	return &FirebaseVerifier{client: client}
}

// Verify implementa Verifier.
func (v *FirebaseVerifier) Verify(ctx context.Context, idToken string) (string, error) {
	tok, err := v.client.VerifyIDToken(ctx, idToken)
	if err != nil {
		return "", err
	}
	return tok.UID, nil
}

type ctxKey struct{}

// UID devuelve el uid verificado que puso Middleware en el contexto.
func UID(ctx context.Context) (string, bool) {
	uid, ok := ctx.Value(ctxKey{}).(string)
	return uid, ok && uid != ""
}

// WithUID devuelve un contexto con uid (útil en tests).
func WithUID(ctx context.Context, uid string) context.Context {
	return context.WithValue(ctx, ctxKey{}, uid)
}

// Middleware exige "Authorization: Bearer <token>" válido. El uid sale solo de
// la verificación (INV-2). Si falta o es inválido llama a unauthorized (401).
func Middleware(v Verifier, unauthorized func(w http.ResponseWriter, r *http.Request, detail string)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := r.Header.Get("Authorization")
			scheme, token, ok := strings.Cut(h, " ")
			token = strings.TrimSpace(token)
			// Exactamente "Bearer <token>": igual que el gateway, un token con
			// espacios internos se rechaza antes de verificarlo.
			if !ok || !strings.EqualFold(scheme, "Bearer") || token == "" || strings.ContainsAny(token, " \t") {
				unauthorized(w, r, "Falta el token Bearer")
				return
			}
			uid, err := v.Verify(r.Context(), token)
			if err != nil || uid == "" {
				unauthorized(w, r, "Token inválido o expirado")
				return
			}
			next.ServeHTTP(w, r.WithContext(WithUID(r.Context(), uid)))
		})
	}
}
