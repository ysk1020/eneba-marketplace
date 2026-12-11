package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"
)

// These tests run real checkouts, so they need a real Postgres with the schema
// applied (migrations 0001-0004). They use TEST_DATABASE_URL, a Neon branch, never
// DATABASE_URL, and skip when it isn't set.
//
// Run with the race detector, many times, so a lucky ordering can't hide a bug:
//   go test -race -count=20 -run Checkout ./...

func testDBApp(t *testing.T) *app {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set: skipping database test")
	}
	if url == os.Getenv("DATABASE_URL") {
		t.Fatal("TEST_DATABASE_URL equals DATABASE_URL: point it at a separate Neon branch")
	}
	db, err := openDB(url)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(db.Close)
	return &app{db: db, jwtSecret: []byte("test-secret-that-is-at-least-32-bytes")}
}

// fixture is one offer with a known number of keys, plus buyers, all created for
// this test only (unique names) and deleted again afterwards.
type fixture struct {
	offerID int64
	keys    []string
	userIDs []int64
}

func newFixture(t *testing.T, a *app, keys, users int) fixture {
	t.Helper()
	ctx := context.Background()
	tag := fmt.Sprintf("test-%d", time.Now().UnixNano())
	var f fixture
	var sellerID, productID int64

	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	must(a.db.QueryRow(ctx, `INSERT INTO sellers (name, rating) VALUES ($1, 4.0) RETURNING id`,
		"Seller "+tag).Scan(&sellerID))
	must(a.db.QueryRow(ctx, `
		INSERT INTO products (name, description, slug, platform, region, genre)
		VALUES ($1, 'Test product.', $1, 'steam', 'global', 'Test') RETURNING id`,
		"product-"+tag).Scan(&productID))
	must(a.db.QueryRow(ctx, `INSERT INTO offers (product_id, seller_id, price) VALUES ($1, $2, 9.99) RETURNING id`,
		productID, sellerID).Scan(&f.offerID))
	for i := range keys {
		code := fmt.Sprintf("KEY-%s-%d", tag, i)
		_, err := a.db.Exec(ctx, `INSERT INTO product_keys (offer_id, key_code) VALUES ($1, $2)`, f.offerID, code)
		must(err)
		f.keys = append(f.keys, code)
	}
	for i := range users {
		var id int64
		must(a.db.QueryRow(ctx, `INSERT INTO users (email, password_hash) VALUES ($1, 'x') RETURNING id`,
			fmt.Sprintf("%s-%d@example.test", tag, i)).Scan(&id))
		f.userIDs = append(f.userIDs, id)
	}

	// Delete in foreign-key order: keys point at items, items at orders and offers.
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM product_keys WHERE offer_id = $1`,
			`DELETE FROM order_items WHERE offer_id = $1`,
		} {
			if _, err := a.db.Exec(ctx, q, f.offerID); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		for _, q := range []string{`DELETE FROM orders WHERE user_id = ANY($1)`, `DELETE FROM users WHERE id = ANY($1)`} {
			if _, err := a.db.Exec(ctx, q, f.userIDs); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		a.db.Exec(ctx, `DELETE FROM offers WHERE id = $1`, f.offerID)
		a.db.Exec(ctx, `DELETE FROM products WHERE id = $1`, productID)
		a.db.Exec(ctx, `DELETE FROM sellers WHERE id = $1`, sellerID)
	})
	return f
}

type checkoutResult struct {
	status int
	order  Order
	body   string
}

// postCheckout calls POST /orders over real HTTP, so the router and requireAuth
// are part of the test, not just the checkout function.
func postCheckout(t *testing.T, a *app, srvURL string, userID int64, idemKey string, offerID int64, qty int) checkoutResult {
	token, err := a.issueToken(userID, time.Now())
	if err != nil {
		t.Error(err)
		return checkoutResult{}
	}
	body, _ := json.Marshal(checkoutRequest{Items: []checkoutLine{{OfferID: offerID, Quantity: qty}}})
	req, _ := http.NewRequest(http.MethodPost, srvURL+"/orders", bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Idempotency-Key", idemKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Error(err) // t.Error, not t.Fatal: this runs in a goroutine
		return checkoutResult{}
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	res := checkoutResult{status: resp.StatusCode, body: string(raw)}
	if resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusOK {
		if err := json.Unmarshal(raw, &res.order); err != nil {
			t.Errorf("decode order: %v (%s)", err, raw)
		}
	}
	return res
}

// runTogether starts fn n times in goroutines that wait on one channel, then
// closes it so they all send at (nearly) the same moment.
func runTogether(n int, fn func(i int) checkoutResult) []checkoutResult {
	results := make([]checkoutResult, n)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			results[i] = fn(i) // each goroutine writes only its own slot: no data race
		}()
	}
	close(start)
	wg.Wait()
	return results
}

// Two buyers, one key, both check out at once: exactly one gets it.
func TestCheckoutLastKeyConcurrent(t *testing.T) {
	a := testDBApp(t)
	f := newFixture(t, a, 1, 2)
	srv := httptest.NewServer(a.routes())
	defer srv.Close()

	results := runTogether(2, func(i int) checkoutResult {
		return postCheckout(t, a, srv.URL, f.userIDs[i], fmt.Sprintf("idem-%d", i), f.offerID, 1)
	})

	winners, losers := 0, 0
	var winner checkoutResult
	var winnerUser int64
	for i, r := range results {
		switch r.status {
		case http.StatusCreated:
			winners++
			winner, winnerUser = r, f.userIDs[i]
		case http.StatusConflict:
			losers++
		default:
			t.Fatalf("buyer %d: unexpected status %d: %s", i, r.status, r.body)
		}
	}
	if winners != 1 || losers != 1 {
		t.Fatalf("got %d × 201 and %d × 409, want exactly one of each", winners, losers)
	}

	// The winner's response carries the one key, and the order is paid.
	if winner.order.Status != "paid" || len(winner.order.Items) != 1 {
		t.Fatalf("winner order = %+v, want paid with 1 item", winner.order)
	}
	if k := winner.order.Items[0].KeyCode; k == nil || *k != f.keys[0] {
		t.Fatalf("winner key = %v, want %s", k, f.keys[0])
	}
	if winner.order.TotalCents != 999 {
		t.Fatalf("total = %d, want 999", winner.order.TotalCents)
	}

	// In the database: the key belongs to the winner's order...
	ctx := context.Background()
	var keyOwner int64
	err := a.db.QueryRow(ctx, `
		SELECT o.user_id FROM product_keys k
		JOIN order_items oi ON oi.id = k.order_item_id
		JOIN orders o ON o.id = oi.order_id
		WHERE k.offer_id = $1`, f.offerID).Scan(&keyOwner)
	if err != nil {
		t.Fatalf("key is not assigned: %v", err)
	}
	if keyOwner != winnerUser {
		t.Fatalf("key belongs to user %d, want winner %d", keyOwner, winnerUser)
	}

	// ...and the loser's pending order was rolled back, not left behind.
	var orderCount int
	a.db.QueryRow(ctx, `SELECT count(*) FROM orders WHERE user_id = ANY($1)`, f.userIDs).Scan(&orderCount)
	if orderCount != 1 {
		t.Fatalf("%d orders exist for the two buyers, want 1", orderCount)
	}
}

// One buyer sends the same checkout twice at once (a double click, or a retry
// after a timeout) with the same Idempotency-Key: one order, one key sold.
func TestCheckoutIdempotencyKeyConcurrent(t *testing.T) {
	a := testDBApp(t)
	f := newFixture(t, a, 2, 1)
	srv := httptest.NewServer(a.routes())
	defer srv.Close()

	results := runTogether(2, func(int) checkoutResult {
		return postCheckout(t, a, srv.URL, f.userIDs[0], "same-key", f.offerID, 1)
	})

	statuses := map[int]int{}
	for _, r := range results {
		statuses[r.status]++
	}
	if statuses[http.StatusCreated] != 1 || statuses[http.StatusOK] != 1 {
		t.Fatalf("statuses = %v, want one 201 and one 200 (%s | %s)", statuses, results[0].body, results[1].body)
	}
	if results[0].order.ID != results[1].order.ID {
		t.Fatalf("order ids %d and %d differ, want the same order", results[0].order.ID, results[1].order.ID)
	}

	var sold int
	a.db.QueryRow(context.Background(),
		`SELECT count(*) FROM product_keys WHERE offer_id = $1 AND order_item_id IS NOT NULL`, f.offerID).Scan(&sold)
	if sold != 1 {
		t.Fatalf("%d keys sold, want 1", sold)
	}

	// A later retry with the same key still returns the same order.
	again := postCheckout(t, a, srv.URL, f.userIDs[0], "same-key", f.offerID, 1)
	if again.status != http.StatusOK || again.order.ID != results[0].order.ID {
		t.Fatalf("retry = %d order %d, want 200 order %d", again.status, again.order.ID, results[0].order.ID)
	}
}

// Orders are private: another user's order id answers 404, and the list is empty.
func TestOrdersOwnUserOnly(t *testing.T) {
	a := testDBApp(t)
	f := newFixture(t, a, 1, 2)
	srv := httptest.NewServer(a.routes())
	defer srv.Close()

	owner, other := f.userIDs[0], f.userIDs[1]
	placed := postCheckout(t, a, srv.URL, owner, "k1", f.offerID, 1)
	if placed.status != http.StatusCreated {
		t.Fatalf("checkout status %d: %s", placed.status, placed.body)
	}

	get := func(userID int64, path string) (int, string) {
		token, _ := a.issueToken(userID, time.Now())
		req, _ := http.NewRequest(http.MethodGet, srv.URL+path, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	path := fmt.Sprintf("/orders/%d", placed.order.ID)
	if code, _ := get(owner, path); code != http.StatusOK {
		t.Fatalf("owner GET %s = %d, want 200", path, code)
	}
	if code, _ := get(other, path); code != http.StatusNotFound {
		t.Fatalf("other user GET %s = %d, want 404", path, code)
	}
	if code, body := get(other, "/orders"); code != http.StatusOK || body != "{\"orders\":[]}\n" {
		t.Fatalf("other user GET /orders = %d %s, want an empty list", code, body)
	}
}
