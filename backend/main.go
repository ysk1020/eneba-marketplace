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
	db        *pgxpool.Pool
	jwtSecret []byte // signs and verifies login tokens (HS256)
}

// minJWTSecretBytes: HS256 uses a 256-bit key, so a shorter secret is easier to
// brute-force than the algorithm allows.
const minJWTSecretBytes = 32

func main() {
	port := getEnv("PORT", "8080")
	frontendOrigin := getEnv("FRONTEND_ORIGIN", "http://localhost:5173")

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is not set")
	}

	// Required, like DATABASE_URL: without it every login would fail, and a
	// default secret would let anyone who reads this code forge tokens.
	jwtSecret := os.Getenv("JWT_SECRET")
	if len(jwtSecret) < minJWTSecretBytes {
		log.Fatalf("JWT_SECRET must be set and at least %d bytes long", minJWTSecretBytes)
	}

	db, err := openDB(databaseURL)
	if err != nil {
		log.Fatalf("database: %v", err)
	}

	a := &app{db: db, jwtSecret: []byte(jwtSecret)}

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
