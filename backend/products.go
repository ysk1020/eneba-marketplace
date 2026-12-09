package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	// Same values as the CHECK constraints in migrations/0001_init.sql.
	allowedPlatforms = map[string]bool{"steam": true, "xbox": true, "psn": true, "epic": true}
	allowedRegions   = map[string]bool{"eu": true, "us": true, "global": true}

	// ORDER BY can't take placeholders, so each allowed sort maps to SQL written here.
	// Every option ends with p.id so the order is unique and pages never overlap.
	// "relevance" isn't here: it needs the search text's placeholder (see relevanceOrder).
	productSorts = map[string]string{
		"newest":     "p.created_at DESC, p.id DESC",
		"price_asc":  "best.price ASC NULLS LAST, p.id",
		"price_desc": "best.price DESC NULLS LAST, p.id",
	}

	// Euros with at most 2 decimals: "20", "19.99". Rejects "1e3", "-5", "Inf".
	priceParam = regexp.MustCompile(`^\d{1,7}(\.\d{1,2})?$`)

	// In ILIKE, % and _ are wildcards and \ escapes. Escape all three so the user's
	// text is matched literally.
	likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
)

const (
	defaultPageSize = 24
	maxPageSize     = 48
	maxPage         = 10000
	minQueryLength  = 2
	maxQueryLength  = 100
)

// Search match: an exact substring (ILIKE) or a close spelling (<%, meaning
// word_similarity >= pg_trgm.word_similarity_threshold, default 0.6), in the name or the
// aliases. Operators, not functions, so the GIN trigram indexes can be used.
// %[1]d = placeholder of the '%text%' pattern, %[2]d = placeholder of the raw text.
// "<%%" is how fmt.Sprintf writes a literal "<%".
const searchCondition = `(p.name ILIKE $%[1]d OR p.search_aliases ILIKE $%[1]d
       OR $%[2]d <%% p.name OR $%[2]d <%% p.search_aliases)`

// Relevance: best word-level fit (name or alias), then the name closest overall
// ("God of War" before "God of War Ragnarok"), then cheapest (same game on several
// platforms), then id. %[1]d = placeholder of the raw search text.
const relevanceOrder = `greatest(word_similarity($%[1]d, p.name), word_similarity($%[1]d, p.search_aliases)) DESC,
         similarity($%[1]d, p.name) DESC,
         best.price ASC NULLS LAST,
         p.id`

// For each product p, the LATERAL subquery picks its cheapest offer that still has an
// unsold key ("best") and counts how many offers have stock. count(*) OVER () runs
// before LIMIT 1, so it counts all in-stock offers. LEFT JOIN keeps products where
// every offer is sold out, with best.* as NULL. Shared by the store and the homepage.
const bestOfferJoin = `
LEFT JOIN LATERAL (
    SELECT o.price,
           o.compare_at_price,
           count(*) OVER () AS offer_count
    FROM offers o
    WHERE o.product_id = p.id
      AND EXISTS (SELECT 1 FROM product_keys k
                  WHERE k.offer_id = o.id AND k.order_item_id IS NULL)
    ORDER BY o.price, o.id
    LIMIT 1
) best ON true`

const productListFrom = "\nFROM products p" + bestOfferJoin

// productCardColumns selects one ProductCard, in the order scanProductCards reads it.
// Needs p (products) and best (bestOfferJoin). discount_percent is only set when the
// card's offer has a compare_at_price (a CHECK keeps it above price, so it's 1-99).
const productCardColumns = `p.id, p.slug, p.name, p.platform, p.region, p.genre, p.cover_image_url,
       (best.price * 100)::bigint,
       (best.compare_at_price * 100)::bigint,
       CASE WHEN best.compare_at_price IS NOT NULL
            THEN round((1 - best.price / best.compare_at_price) * 100)::int END,
       coalesce(best.offer_count, 0)`

// scanProductCards reads rows selected with productCardColumns and closes them.
// Returns [] rather than nil so the JSON is an empty array, not null.
func scanProductCards(rows pgx.Rows) ([]ProductCard, error) {
	defer rows.Close()
	cards := []ProductCard{}
	for rows.Next() {
		var c ProductCard
		if err := rows.Scan(&c.ID, &c.Slug, &c.Name, &c.Platform, &c.Region, &c.Genre,
			&c.CoverImageURL, &c.PriceCents, &c.CompareAtPriceCents, &c.DiscountPercent,
			&c.OfferCount); err != nil {
			return nil, err
		}
		cards = append(cards, c)
	}
	return cards, rows.Err()
}

// productQuery is the parsed, validated query string. where holds SQL fragments
// written in this file; user values only ever go into args.
type productQuery struct {
	where    []string
	args     []any
	orderBy  string
	page     int
	pageSize int
}

// addArg stores a value and returns its placeholder number (1 for $1, 2 for $2, ...).
func (pq *productQuery) addArg(value any) int {
	pq.args = append(pq.args, value)
	return len(pq.args)
}

// add stores a value and a condition that uses it. condition contains one %d, which
// becomes the value's placeholder number.
func (pq *productQuery) add(condition string, value any) {
	pq.where = append(pq.where, fmt.Sprintf(condition, pq.addArg(value)))
}

func parseProductQuery(v url.Values) (productQuery, error) {
	pq := productQuery{page: 1, pageSize: defaultPageSize}

	if platforms := v["platform"]; len(platforms) > 0 {
		for _, p := range platforms {
			if !allowedPlatforms[p] {
				return pq, fmt.Errorf("unknown platform %q", p)
			}
		}
		pq.add("p.platform = ANY($%d)", platforms)
	}

	if regions := v["region"]; len(regions) > 0 {
		for _, r := range regions {
			if !allowedRegions[r] {
				return pq, fmt.Errorf("unknown region %q", r)
			}
		}
		pq.add("p.region = ANY($%d)", regions)
	}

	minCents, hasMin, err := parsePriceCents(v, "min_price")
	if err != nil {
		return pq, err
	}
	maxCents, hasMax, err := parsePriceCents(v, "max_price")
	if err != nil {
		return pq, err
	}
	if hasMin && hasMax && minCents > maxCents {
		return pq, errors.New("min_price must not be greater than max_price")
	}
	// Compared in cents so the comparison stays exact; best.price * 100 is numeric.
	if hasMin {
		pq.add("best.price * 100 >= $%d", minCents)
	}
	if hasMax {
		pq.add("best.price * 100 <= $%d", maxCents)
	}

	searchArg := 0 // placeholder number of the raw search text; 0 = no search
	if q := strings.TrimSpace(v.Get("q")); q != "" {
		n := len([]rune(q))
		if n < minQueryLength {
			return pq, fmt.Errorf("q must be at least %d characters", minQueryLength)
		}
		if n > maxQueryLength {
			return pq, fmt.Errorf("q must be at most %d characters", maxQueryLength)
		}
		patternArg := pq.addArg("%" + likeEscaper.Replace(q) + "%")
		searchArg = pq.addArg(q)
		pq.where = append(pq.where, fmt.Sprintf(searchCondition, patternArg, searchArg))
	}

	// Default sort: relevance when searching, newest otherwise. "relevance" without a
	// search has nothing to rank by, so it falls back to newest instead of failing.
	sort := v.Get("sort")
	switch {
	case sort == "" || sort == "relevance":
		if searchArg > 0 {
			pq.orderBy = fmt.Sprintf(relevanceOrder, searchArg)
		} else {
			pq.orderBy = productSorts["newest"]
		}
	case productSorts[sort] != "":
		pq.orderBy = productSorts[sort]
	default:
		return pq, fmt.Errorf("unknown sort %q (use relevance, newest, price_asc or price_desc)", sort)
	}

	if s := v.Get("page"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 || n > maxPage {
			return pq, fmt.Errorf("page must be a whole number from 1 to %d", maxPage)
		}
		pq.page = n
	}

	if s := v.Get("page_size"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 || n > maxPageSize {
			return pq, fmt.Errorf("page_size must be a whole number from 1 to %d", maxPageSize)
		}
		pq.pageSize = n
	}

	return pq, nil
}

// parsePriceCents reads a euro amount like "19.99" and returns it in cents.
func parsePriceCents(v url.Values, name string) (cents int64, ok bool, err error) {
	s := v.Get(name)
	if s == "" {
		return 0, false, nil
	}
	if !priceParam.MatchString(s) {
		return 0, false, fmt.Errorf("%s must be an amount in euros like 20 or 19.99", name)
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false, fmt.Errorf("%s must be an amount in euros like 20 or 19.99", name)
	}
	return int64(math.Round(f * 100)), true, nil
}

// handleListProducts serves GET /products: the store catalog with optional filters
// (platform, region, min_price, max_price, q), sort and page. It is also the search
// endpoint: the navbar calls it with ?q=...&page_size=5.
func (a *app) handleListProducts(w http.ResponseWriter, r *http.Request) {
	pq, err := parseProductQuery(r.URL.Query())
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	whereSQL := ""
	if len(pq.where) > 0 {
		whereSQL = "\nWHERE " + strings.Join(pq.where, "\n  AND ")
	}

	// Same FROM + WHERE as the page query, so the total matches the filtered list.
	var total int
	if err := a.db.QueryRow(ctx, "SELECT count(*)"+productListFrom+whereSQL, pq.args...).Scan(&total); err != nil {
		log.Printf("list products: count: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load products")
		return
	}

	listSQL := "\nSELECT " + productCardColumns +
		productListFrom + whereSQL +
		"\nORDER BY " + pq.orderBy +
		fmt.Sprintf("\nLIMIT $%d OFFSET $%d", len(pq.args)+1, len(pq.args)+2)
	args := append(pq.args, pq.pageSize, (pq.page-1)*pq.pageSize)

	rows, err := a.db.Query(ctx, listSQL, args...)
	if err != nil {
		log.Printf("list products: query: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load products")
		return
	}
	items, err := scanProductCards(rows)
	if err != nil {
		log.Printf("list products: scan: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load products")
		return
	}

	writeJSON(w, http.StatusOK, ProductList{
		Items:      items,
		Page:       pq.page,
		PageSize:   pq.pageSize,
		Total:      total,
		TotalPages: (total + pq.pageSize - 1) / pq.pageSize,
	})
}

// handleGetProduct serves GET /products/{slug}: the product page with every seller's
// offer. Two queries: the product (404 if missing), then its offers.
func (a *app) handleGetProduct(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	var p ProductDetail
	err := a.db.QueryRow(ctx, `
SELECT id, slug, name, description, platform, region, genre, cover_image_url
FROM products
WHERE slug = $1`, slug).Scan(
		&p.ID, &p.Slug, &p.Name, &p.Description, &p.Platform, &p.Region, &p.Genre, &p.CoverImageURL)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "product not found")
		return
	}
	if err != nil {
		log.Printf("get product %q: %v", slug, err)
		writeError(w, http.StatusInternalServerError, "could not load product")
		return
	}

	// stock runs once per offer and counts its unsold keys; its WHERE matches the
	// partial index product_keys_unsold_idx. CROSS (not LEFT) because count(*)
	// always returns exactly one row, 0 included. Order: in stock first, then
	// cheapest, then offer id so equal prices keep a fixed order.
	rows, err := a.db.Query(ctx, `
SELECT o.id, s.id, s.name, s.rating::float8,
       (o.price * 100)::bigint,
       (o.compare_at_price * 100)::bigint,
       stock.keys_left
FROM offers o
JOIN sellers s ON s.id = o.seller_id
CROSS JOIN LATERAL (
    SELECT count(*) AS keys_left
    FROM product_keys k
    WHERE k.offer_id = o.id AND k.order_item_id IS NULL
) stock
WHERE o.product_id = $1
ORDER BY stock.keys_left = 0, o.price, o.id`, p.ID)
	if err != nil {
		log.Printf("get product %q: offers: %v", slug, err)
		writeError(w, http.StatusInternalServerError, "could not load product")
		return
	}
	defer rows.Close()

	p.Offers = []Offer{} // [] rather than null when the product has no sellers
	for rows.Next() {
		var o Offer
		if err := rows.Scan(&o.ID, &o.Seller.ID, &o.Seller.Name, &o.Seller.Rating,
			&o.PriceCents, &o.CompareAtPriceCents, &o.KeysLeft); err != nil {
			log.Printf("get product %q: scan offer: %v", slug, err)
			writeError(w, http.StatusInternalServerError, "could not load product")
			return
		}
		p.Offers = append(p.Offers, o)
	}
	if err := rows.Err(); err != nil {
		log.Printf("get product %q: offers rows: %v", slug, err)
		writeError(w, http.StatusInternalServerError, "could not load product")
		return
	}

	writeJSON(w, http.StatusOK, p)
}
