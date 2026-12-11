package main

import (
	"context"
	"log"
	"net/http"
	"time"
)

func (a *app) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", a.handleHealth)
	mux.HandleFunc("GET /products", a.handleListProducts)
	mux.HandleFunc("GET /products/{slug}", a.handleGetProduct)
	mux.HandleFunc("GET /homepage", a.handleHomepage)

	mux.HandleFunc("POST /auth/register", a.handleRegister)
	mux.HandleFunc("POST /auth/login", a.handleLogin)

	// Protected: requireAuth runs after the router, only on these routes. It answers
	// 401 itself, or passes the request on with the user id in its context.
	mux.Handle("GET /me", a.requireAuth(a.handleMe))
	mux.Handle("POST /orders", a.requireAuth(a.handleCreateOrder))
	mux.Handle("GET /orders", a.requireAuth(a.handleListOrders))
	mux.Handle("GET /orders/{id}", a.requireAuth(a.handleGetOrder))
	return mux
}

// handleHealth reports 503 when the database is unreachable, so Render's health
// check and the frontend both see the backend as down rather than half-working.
func (a *app) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	if err := a.db.Ping(ctx); err != nil {
		log.Printf("health: database ping failed: %v", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "error", "database": "unreachable"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "ok"})
}
