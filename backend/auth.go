package main

import (
	"errors"
	"log"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

const (
	tokenTTL = 24 * time.Hour

	minPasswordChars = 8
	// bcrypt only looks at the first 72 bytes, and Go's bcrypt returns an error
	// above that. Rejecting longer passwords is clearer than silently cutting them.
	maxPasswordBytes = 72
	maxEmailBytes    = 254
)

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// handleRegister creates an account and logs it in straight away (returns a token).
func (a *app) handleRegister(w http.ResponseWriter, r *http.Request) {
	var req credentials
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	email, err := normalizeEmail(req.Email)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := validatePassword(req.Password); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Printf("register: hash password: %v", err)
		writeError(w, http.StatusInternalServerError, "could not create account")
		return
	}

	// No SELECT first: two sign-ups with the same email could both pass that check.
	// The UNIQUE constraint on users.email decides, and its error becomes the 409.
	var u User
	err = a.db.QueryRow(r.Context(),
		`INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at`,
		email, string(hash),
	).Scan(&u.ID, &u.Email, &u.CreatedAt)
	if isUniqueViolation(err) {
		writeError(w, http.StatusConflict, "an account with this email already exists")
		return
	}
	if err != nil {
		log.Printf("register: insert user: %v", err)
		writeError(w, http.StatusInternalServerError, "could not create account")
		return
	}

	a.writeAuthResponse(w, http.StatusCreated, u)
}

// handleLogin answers "invalid email or password" for both an unknown email and a
// wrong password, so login can't be used to find out who has an account.
func (a *app) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req credentials
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if req.Email == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password are required")
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))

	var u User
	var hash string
	err := a.db.QueryRow(r.Context(),
		`SELECT id, email, created_at, password_hash FROM users WHERE email = $1`, email,
	).Scan(&u.ID, &u.Email, &u.CreatedAt, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		// Spend the same bcrypt time as a real check. Otherwise an unknown email
		// answers ~50ms faster than a wrong password and gives the email away.
		_ = bcrypt.CompareHashAndPassword(dummyHash(), []byte(req.Password))
		writeError(w, http.StatusUnauthorized, "invalid email or password")
		return
	}
	if err != nil {
		log.Printf("login: load user: %v", err)
		writeError(w, http.StatusInternalServerError, "could not log in")
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
		writeError(w, http.StatusUnauthorized, "invalid email or password")
		return
	}

	a.writeAuthResponse(w, http.StatusOK, u)
}

// handleMe reads the user from the database instead of trusting the token alone,
// so a token for a deleted account stops working.
func (a *app) handleMe(w http.ResponseWriter, r *http.Request) {
	userID, ok := userIDFrom(r.Context())
	if !ok {
		unauthorized(w)
		return
	}
	var u User
	err := a.db.QueryRow(r.Context(),
		`SELECT id, email, created_at FROM users WHERE id = $1`, userID,
	).Scan(&u.ID, &u.Email, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		unauthorized(w)
		return
	}
	if err != nil {
		log.Printf("me: load user: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (a *app) writeAuthResponse(w http.ResponseWriter, status int, u User) {
	token, err := a.issueToken(u.ID, time.Now())
	if err != nil {
		log.Printf("auth: sign token: %v", err)
		writeError(w, http.StatusInternalServerError, "could not create login token")
		return
	}
	writeJSON(w, status, AuthResponse{Token: token, User: u})
}

// issueToken signs a JWT whose subject is the user id, valid for tokenTTL.
func (a *app) issueToken(userID int64, now time.Time) (string, error) {
	claims := jwt.RegisteredClaims{
		Subject:   strconv.FormatInt(userID, 10),
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(tokenTTL)),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(a.jwtSecret)
}

// parseToken checks the signature and expiry and returns the user id.
// WithValidMethods pins HS256: a token claiming "alg":"none" or any other
// algorithm is rejected before its signature is even looked at.
func (a *app) parseToken(token string) (int64, error) {
	claims := &jwt.RegisteredClaims{}
	_, err := jwt.ParseWithClaims(token, claims,
		func(*jwt.Token) (any, error) { return a.jwtSecret, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		return 0, err
	}
	id, err := strconv.ParseInt(claims.Subject, 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("token subject is not a user id")
	}
	return id, nil
}

// normalizeEmail lowercases and trims, then checks it's a bare address.
// mail.ParseAddress alone would also accept `Name <a@b.c>`, so the parsed
// address must equal the input.
func normalizeEmail(raw string) (string, error) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if email == "" {
		return "", errors.New("email is required")
	}
	if len(email) > maxEmailBytes {
		return "", errors.New("email is too long")
	}
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email {
		return "", errors.New("email is not a valid address")
	}
	return email, nil
}

func validatePassword(pw string) error {
	if utf8.RuneCountInString(pw) < minPasswordChars {
		return errors.New("password must be at least 8 characters")
	}
	if len(pw) > maxPasswordBytes {
		return errors.New("password must be at most 72 bytes")
	}
	return nil
}

// dummyHash is computed once, on the first login with an unknown email.
var dummyHash = sync.OnceValue(func() []byte {
	h, err := bcrypt.GenerateFromPassword([]byte("not-a-real-password"), bcrypt.DefaultCost)
	if err != nil {
		panic(err) // only fails for passwords over 72 bytes
	}
	return h
})

// isUniqueViolation reports Postgres error 23505 (a UNIQUE constraint was hit).
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
