package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// app holds what handlers share. Handlers are methods on it, so they reach the
// database through a.db rather than a global variable, and tests can build an
// app with a test database.
type app struct {
	db *pgxpool.Pool
}

func main() {
	port := getEnv("PORT", "8080")
	frontendOrigin := getEnv("FRONTEND_ORIGIN", "http://localhost:5173")

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is not set")
	}

	db, err := openDB(databaseURL)
	if err != nil {
		log.Fatalf("database: %v", err)
	}

	a := &app{db: db}

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           withCORS(frontendOrigin, withLogging(a.routes())),
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("listening on :%s", port)
	log.Fatal(srv.ListenAndServe())
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
