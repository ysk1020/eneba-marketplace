package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strconv"

	"github.com/jackc/pgx/v5"
)

const (
	maxCheckoutLines       = 20
	maxQuantityPerOffer    = 10
	maxIdempotencyKeyBytes = 100
)

type checkoutLine struct {
	OfferID  int64 `json:"offer_id"`
	Quantity int   `json:"quantity"`
}

type checkoutRequest struct {
	Items []checkoutLine `json:"items"`
}

// checkoutError is a failure the buyer caused or can act on (bad offer, not enough
// keys). Its message is sent as-is; any other error becomes a generic 500.
type checkoutError struct {
	status  int
	message string
}

func (e *checkoutError) Error() string { return e.message }

// handleCreateOrder is checkout. The Idempotency-Key header makes it safe to retry:
// the first request with a key creates the order (201); any later request from the
// same user with the same key gets that order back (200) and buys nothing.
func (a *app) handleCreateOrder(w http.ResponseWriter, r *http.Request) {
	userID, ok := userIDFrom(r.Context())
	if !ok {
		unauthorized(w)
		return
	}

	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" || len(idemKey) > maxIdempotencyKeyBytes {
		writeError(w, http.StatusBadRequest, "Idempotency-Key header is required (1-100 characters)")
		return
	}

	var req checkoutRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	lines, err := normalizeCheckoutLines(req.Items)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	orderID, created, err := a.checkout(r.Context(), userID, idemKey, lines)
	var ce *checkoutError
	if errors.As(err, &ce) {
		writeError(w, ce.status, ce.message)
		return
	}
	if err != nil {
		log.Printf("checkout: user %d: %v", userID, err)
		writeError(w, http.StatusInternalServerError, "could not complete checkout")
		return
	}

	orders, err := a.loadOrders(r.Context(), userID, &orderID)
	if err != nil || len(orders) != 1 {
		// The order is committed; only reading it back failed. The buyer will see
		// it in GET /orders, and a retry with the same key returns it.
		log.Printf("checkout: reload order %d: %v", orderID, err)
		writeError(w, http.StatusInternalServerError, "order placed, but it could not be loaded; check your orders")
		return
	}

	status := http.StatusCreated
	if !created {
		status = http.StatusOK
	}
	writeJSON(w, status, orders[0])
}

// normalizeCheckoutLines validates the cart and merges repeated offers, then sorts
// by offer id. A fixed order means two checkouts always lock rows in the same
// order, which rules out them waiting on each other in a cycle (a deadlock).
func normalizeCheckoutLines(items []checkoutLine) ([]checkoutLine, error) {
	if len(items) == 0 {
		return nil, errors.New("items must not be empty")
	}
	if len(items) > maxCheckoutLines {
		return nil, fmt.Errorf("at most %d items per order", maxCheckoutLines)
	}
	merged := map[int64]int{}
	for _, it := range items {
		if it.OfferID <= 0 {
			return nil, errors.New("offer_id must be a positive integer")
		}
		if it.Quantity < 1 || it.Quantity > maxQuantityPerOffer {
			return nil, fmt.Errorf("quantity must be between 1 and %d", maxQuantityPerOffer)
		}
		merged[it.OfferID] += it.Quantity
	}
	lines := make([]checkoutLine, 0, len(merged))
	for id, qty := range merged {
		if qty > maxQuantityPerOffer {
			return nil, fmt.Errorf("at most %d keys per offer", maxQuantityPerOffer)
		}
		lines = append(lines, checkoutLine{OfferID: id, Quantity: qty})
	}
	slices.SortFunc(lines, func(x, y checkoutLine) int { return cmp.Compare(x.OfferID, y.OfferID) })
	return lines, nil
}

// checkout runs the whole purchase in one transaction: everything below is saved
// together at COMMIT, or not at all. created is false when the idempotency key
// already had an order, which is then returned instead of buying again.
func (a *app) checkout(ctx context.Context, userID int64, idemKey string, lines []checkoutLine) (orderID int64, created bool, err error) {
	tx, err := a.db.Begin(ctx)
	if err != nil {
		return 0, false, fmt.Errorf("begin: %w", err)
	}
	// Undo everything unless Commit succeeds. After a commit this is a no-op.
	defer tx.Rollback(ctx)

	// 1. The order row, pending. ON CONFLICT targets UNIQUE (user_id, idempotency_key).
	//    If another request with the same key is still running, Postgres makes this
	//    insert wait for it: if that one commits we get no row and return its order;
	//    if it rolls back (say, out of stock) our insert goes through and we try again.
	err = tx.QueryRow(ctx, `
		INSERT INTO orders (user_id, status, total_amount, idempotency_key)
		VALUES ($1, 'pending', 0, $2)
		ON CONFLICT (user_id, idempotency_key) DO NOTHING
		RETURNING id`, userID, idemKey).Scan(&orderID)
	if errors.Is(err, pgx.ErrNoRows) {
		_ = tx.Rollback(ctx)
		err = a.db.QueryRow(ctx,
			`SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`, userID, idemKey,
		).Scan(&orderID)
		if err != nil {
			return 0, false, fmt.Errorf("load existing order for idempotency key: %w", err)
		}
		return orderID, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("insert order: %w", err)
	}

	var totalCents int64
	for _, line := range lines {
		// 2. The current price, read from the database. The price in the client's
		//    cart is never used: it may be stale or edited.
		var priceCents int64
		var productName string
		err := tx.QueryRow(ctx, `
			SELECT (o.price * 100)::bigint, p.name
			FROM offers o JOIN products p ON p.id = o.product_id
			WHERE o.id = $1`, line.OfferID).Scan(&priceCents, &productName)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, false, &checkoutError{http.StatusBadRequest, fmt.Sprintf("offer %d does not exist", line.OfferID)}
		}
		if err != nil {
			return 0, false, fmt.Errorf("load offer %d: %w", line.OfferID, err)
		}

		// 3. Claim keys. FOR UPDATE locks the rows we pick until COMMIT/ROLLBACK, so no
		//    other checkout can take them. SKIP LOCKED makes other checkouts pass over
		//    rows locked here and take the next free key instead of queueing behind us.
		//    The WHERE matches the partial index product_keys_unsold_idx.
		rows, err := tx.Query(ctx, `
			SELECT id FROM product_keys
			WHERE offer_id = $1 AND order_item_id IS NULL
			ORDER BY id
			LIMIT $2
			FOR UPDATE SKIP LOCKED`, line.OfferID, line.Quantity)
		if err != nil {
			return 0, false, fmt.Errorf("claim keys for offer %d: %w", line.OfferID, err)
		}
		keyIDs, err := pgx.CollectRows(rows, pgx.RowTo[int64])
		if err != nil {
			return 0, false, fmt.Errorf("read claimed keys for offer %d: %w", line.OfferID, err)
		}
		if len(keyIDs) < line.Quantity {
			// Returning an error makes the deferred Rollback undo the pending order
			// and release every key already locked for earlier lines.
			return 0, false, &checkoutError{http.StatusConflict, "not enough keys left for " + productName}
		}

		// 4. One order item per key, with the price copied, then link the key to it.
		for _, keyID := range keyIDs {
			var itemID int64
			err := tx.QueryRow(ctx, `
				INSERT INTO order_items (order_id, offer_id, price_at_purchase)
				VALUES ($1, $2, $3::numeric / 100)
				RETURNING id`, orderID, line.OfferID, priceCents).Scan(&itemID)
			if err != nil {
				return 0, false, fmt.Errorf("insert order item: %w", err)
			}
			// "AND order_item_id IS NULL" is a second safety check: the row lock
			// already guarantees it, so 0 rows here would mean a bug, not a race.
			tag, err := tx.Exec(ctx,
				`UPDATE product_keys SET order_item_id = $1 WHERE id = $2 AND order_item_id IS NULL`,
				itemID, keyID)
			if err != nil {
				return 0, false, fmt.Errorf("assign key %d: %w", keyID, err)
			}
			if tag.RowsAffected() != 1 {
				return 0, false, fmt.Errorf("key %d was already sold", keyID)
			}
			totalCents += priceCents
		}
	}

	// 5. Simulated payment: always succeeds, inside the same transaction, so no other
	//    connection ever sees this order as 'pending'. A real payment provider can't
	//    be called inside an open transaction; see backend-log.md.
	_, err = tx.Exec(ctx,
		`UPDATE orders SET status = 'paid', total_amount = $2::numeric / 100 WHERE id = $1`,
		orderID, totalCents)
	if err != nil {
		return 0, false, fmt.Errorf("mark order paid: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, false, fmt.Errorf("commit: %w", err)
	}
	return orderID, true, nil
}

// handleListOrders returns the user's orders, newest first. No pagination yet.
func (a *app) handleListOrders(w http.ResponseWriter, r *http.Request) {
	userID, ok := userIDFrom(r.Context())
	if !ok {
		unauthorized(w)
		return
	}
	orders, err := a.loadOrders(r.Context(), userID, nil)
	if err != nil {
		log.Printf("list orders: user %d: %v", userID, err)
		writeError(w, http.StatusInternalServerError, "could not load orders")
		return
	}
	writeJSON(w, http.StatusOK, map[string][]Order{"orders": orders})
}

// handleGetOrder answers 404 for someone else's order, not 403, so ids can't be
// probed to learn which orders exist.
func (a *app) handleGetOrder(w http.ResponseWriter, r *http.Request) {
	userID, ok := userIDFrom(r.Context())
	if !ok {
		unauthorized(w)
		return
	}
	orderID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || orderID <= 0 {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}
	orders, err := a.loadOrders(r.Context(), userID, &orderID)
	if err != nil {
		log.Printf("get order %d: %v", orderID, err)
		writeError(w, http.StatusInternalServerError, "could not load order")
		return
	}
	if len(orders) == 0 {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}
	writeJSON(w, http.StatusOK, orders[0])
}

// loadOrders reads a user's orders (or one of them, when orderID is set) with
// their items and keys, in two queries: the orders, then every item of those
// orders at once. Items are then attached to their order in Go. The user_id
// filter is what keeps one user from reading another's orders and keys.
func (a *app) loadOrders(ctx context.Context, userID int64, orderID *int64) ([]Order, error) {
	rows, err := a.db.Query(ctx, `
		SELECT id, status, (total_amount * 100)::bigint, created_at
		FROM orders
		WHERE user_id = $1 AND ($2::bigint IS NULL OR id = $2)
		ORDER BY created_at DESC, id DESC`, userID, orderID)
	if err != nil {
		return nil, fmt.Errorf("query orders: %w", err)
	}
	orders, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Order, error) {
		o := Order{Items: []OrderItem{}}
		err := row.Scan(&o.ID, &o.Status, &o.TotalCents, &o.CreatedAt)
		return o, err
	})
	if err != nil {
		return nil, fmt.Errorf("scan orders: %w", err)
	}
	if len(orders) == 0 {
		return []Order{}, nil
	}

	ids := make([]int64, len(orders))
	index := make(map[int64]int, len(orders))
	for i, o := range orders {
		ids[i] = o.ID
		index[o.ID] = i
	}

	// LEFT JOIN on the key: an item without one still shows (key_code null)
	// rather than disappearing from the order.
	rows, err = a.db.Query(ctx, `
		SELECT oi.order_id, oi.id, oi.offer_id, s.name, (oi.price_at_purchase * 100)::bigint,
		       k.key_code, p.name, p.slug, p.platform, p.region, p.cover_image_url
		FROM order_items oi
		JOIN offers o   ON o.id = oi.offer_id
		JOIN sellers s  ON s.id = o.seller_id
		JOIN products p ON p.id = o.product_id
		LEFT JOIN product_keys k ON k.order_item_id = oi.id
		WHERE oi.order_id = ANY($1)
		ORDER BY oi.order_id, oi.id`, ids)
	if err != nil {
		return nil, fmt.Errorf("query order items: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var orderOf int64
		var it OrderItem
		if err := rows.Scan(&orderOf, &it.ID, &it.OfferID, &it.SellerName, &it.PriceCents,
			&it.KeyCode, &it.Product.Name, &it.Product.Slug, &it.Product.Platform,
			&it.Product.Region, &it.Product.CoverImageURL); err != nil {
			return nil, fmt.Errorf("scan order item: %w", err)
		}
		o := &orders[index[orderOf]]
		o.Items = append(o.Items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read order items: %w", err)
	}
	return orders, nil
}
