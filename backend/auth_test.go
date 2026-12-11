package main

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// These tests need no database: they check token handling and requireAuth only.

func testSecretApp() *app {
	return &app{jwtSecret: []byte("test-secret-that-is-at-least-32-bytes")}
}

// echoUserID is a stand-in protected handler: it writes the id requireAuth stored.
func echoUserID(w http.ResponseWriter, r *http.Request) {
	id, ok := userIDFrom(r.Context())
	if !ok {
		w.WriteHeader(http.StatusTeapot)
		return
	}
	w.Write([]byte(strconv.FormatInt(id, 10)))
}

func TestRequireAuth(t *testing.T) {
	a := testSecretApp()
	now := time.Now()

	valid, err := a.issueToken(42, now)
	if err != nil {
		t.Fatal(err)
	}
	expired, _ := a.issueToken(42, now.Add(-25*time.Hour))
	otherSecret, _ := (&app{jwtSecret: []byte("a-different-secret-also-32-bytes-long")}).issueToken(42, now)
	// "alg": "none" with no signature: must be rejected even though the claims are fine.
	none, _ := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.RegisteredClaims{
		Subject:   "42",
		ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
	}).SignedString(jwt.UnsafeAllowNoneSignatureType)

	cases := []struct {
		name       string
		header     string
		wantStatus int
		wantBody   string
	}{
		{"valid token", "Bearer " + valid, http.StatusOK, "42"},
		{"scheme is case-insensitive", "bearer " + valid, http.StatusOK, "42"},
		{"no header", "", http.StatusUnauthorized, ""},
		{"wrong scheme", "Basic " + valid, http.StatusUnauthorized, ""},
		{"empty token", "Bearer ", http.StatusUnauthorized, ""},
		{"garbage", "Bearer not.a.jwt", http.StatusUnauthorized, ""},
		{"expired", "Bearer " + expired, http.StatusUnauthorized, ""},
		{"signed with another secret", "Bearer " + otherSecret, http.StatusUnauthorized, ""},
		{"alg none", "Bearer " + none, http.StatusUnauthorized, ""},
	}

	h := a.requireAuth(echoUserID)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/me", nil)
			if tc.header != "" {
				req.Header.Set("Authorization", tc.header)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %s)", rec.Code, tc.wantStatus, rec.Body)
			}
			if tc.wantBody != "" && rec.Body.String() != tc.wantBody {
				t.Fatalf("body = %q, want %q", rec.Body, tc.wantBody)
			}
		})
	}
}

// The CORS layer must answer the preflight before auth runs: the browser sends
// OPTIONS without the Authorization header, and a 401 there would block checkout.
func TestPreflightSkipsAuth(t *testing.T) {
	h := withCORS("http://localhost:5173", testSecretApp().routes())
	req := httptest.NewRequest(http.MethodOptions, "/orders", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", rec.Code)
	}
}

func TestNormalizeEmail(t *testing.T) {
	good := map[string]string{
		"a@b.co":             "a@b.co",
		"  Ana@Example.COM ": "ana@example.com",
	}
	for in, want := range good {
		got, err := normalizeEmail(in)
		if err != nil || got != want {
			t.Errorf("normalizeEmail(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "no-at-sign", "Ana <ana@example.com>", "a@", "@b.co"} {
		if _, err := normalizeEmail(in); err == nil {
			t.Errorf("normalizeEmail(%q) accepted, want error", in)
		}
	}
}

func TestValidatePassword(t *testing.T) {
	cases := map[string]bool{
		"1234567":                      false, // 7 characters
		"12345678":                     true,
		"ääääääää":                     true, // 8 characters, 16 bytes
		string(make([]byte, 73)):       false,
		"correct horse battery staple": true,
	}
	for pw, ok := range cases {
		if err := validatePassword(pw); (err == nil) != ok {
			t.Errorf("validatePassword(len %d) error = %v, want ok=%v", len(pw), err, ok)
		}
	}
}

func TestNormalizeCheckoutLines(t *testing.T) {
	lines, err := normalizeCheckoutLines([]checkoutLine{{5, 1}, {2, 1}, {5, 2}})
	if err != nil {
		t.Fatal(err)
	}
	want := []checkoutLine{{2, 1}, {5, 3}} // merged and sorted by offer id
	if len(lines) != len(want) || lines[0] != want[0] || lines[1] != want[1] {
		t.Fatalf("got %v, want %v", lines, want)
	}

	bad := [][]checkoutLine{
		nil,
		{{0, 1}},
		{{1, 0}},
		{{1, 11}},
		{{1, 6}, {1, 5}}, // 11 after merging
	}
	for _, items := range bad {
		if _, err := normalizeCheckoutLines(items); err == nil {
			t.Errorf("normalizeCheckoutLines(%v) accepted, want error", items)
		}
	}
}
