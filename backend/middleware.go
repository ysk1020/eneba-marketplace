package main

import (
	"context"
	"log"
	"net/http"
	"strings"
	"time"
)

func withLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start))
	})
}

// The frontend (Vercel) and backend (Render) are on different domains, so the
// browser only lets the frontend read our responses if these headers allow it.
// This must stay the outermost layer: a browser sends an OPTIONS preflight before
// any request carrying Authorization, and the preflight has no token. Answering it
// here means requireAuth never sees it and never turns it into a 401.
func withCORS(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", allowedOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Idempotency-Key")
		w.Header().Set("Vary", "Origin")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ctxKey is unexported, so no other package can read or overwrite the value
// requireAuth stores: a plain string key like "user_id" could collide.
type ctxKey int

const userIDKey ctxKey = 0

// requireAuth protects one route. It checks "Authorization: Bearer <token>" and
// either answers 401 itself (next never runs) or calls next with the user id in
// the request context.
func (a *app) requireAuth(next http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := bearerToken(r.Header.Get("Authorization"))
		if !ok {
			unauthorized(w)
			return
		}
		userID, err := a.parseToken(token)
		if err != nil {
			unauthorized(w)
			return
		}
		ctx := context.WithValue(r.Context(), userIDKey, userID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// userIDFrom returns the id requireAuth stored. ok is false only if the handler
// was registered without requireAuth, which is a programming mistake.
func userIDFrom(ctx context.Context) (int64, bool) {
	id, ok := ctx.Value(userIDKey).(int64)
	return id, ok
}

// bearerToken extracts the token from an Authorization header. The scheme name is
// case-insensitive (RFC 7235); the token itself is not.
func bearerToken(header string) (string, bool) {
	const prefix = "bearer "
	if len(header) <= len(prefix) || !strings.EqualFold(header[:len(prefix)], prefix) {
		return "", false
	}
	token := strings.TrimSpace(header[len(prefix):])
	return token, token != ""
}

// unauthorized gives every auth failure the same answer, so a caller can't tell a
// forged token from an expired one.
func unauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", "Bearer")
	writeError(w, http.StatusUnauthorized, "unauthorized")
}
