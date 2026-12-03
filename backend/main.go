package main

import (
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	port := getEnv("PORT", "8080")
	frontendOrigin := getEnv("FRONTEND_ORIGIN", "http://localhost:5173")

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           withCORS(frontendOrigin, withLogging(routes())),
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
