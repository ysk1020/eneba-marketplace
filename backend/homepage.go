package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"
)

// homepageRowSize is how many products a product_row block shows.
const homepageRowSize = 8

// blockBuilder builds one homepage block from its own query.
type blockBuilder func(ctx context.Context) (HomepageBlock, error)

// handleHomepage serves GET /homepage. Each block comes from its own function and its
// own query, so the frontend renders only what it receives. To add a block, write a
// builder and add it to this list (the list order is the page order).
func (a *app) handleHomepage(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	blocks, err := buildHomepage(ctx, []blockBuilder{
		a.bannersBlock,
		a.bestSellersBlock,
		a.dealsBlock,
	})
	if err != nil {
		log.Printf("homepage: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load homepage")
		return
	}

	writeJSON(w, http.StatusOK, Homepage{Blocks: blocks})
}

// buildHomepage runs the builders one after another, in order. A builder that fails is
// logged and skipped, and a block with nothing to show is left out, so one broken block
// can't take down the page. It returns an error only when every builder failed.
func buildHomepage(ctx context.Context, builders []blockBuilder) ([]HomepageBlock, error) {
	blocks := []HomepageBlock{}
	failed := 0
	for _, build := range builders {
		block, err := build(ctx)
		if err != nil {
			log.Printf("homepage: block skipped: %v", err)
			failed++
			continue
		}
		if len(block.Banners) == 0 && len(block.Products) == 0 {
			continue
		}
		blocks = append(blocks, block)
	}
	if len(builders) > 0 && failed == len(builders) {
		return nil, errors.New("every homepage block failed")
	}
	return blocks, nil
}

// bannersBlock: active banners in their editorial order, with the linked product's slug.
func (a *app) bannersBlock(ctx context.Context) (HomepageBlock, error) {
	rows, err := a.db.Query(ctx, `
SELECT b.id, b.title, b.image_url, p.slug
FROM banners b
LEFT JOIN products p ON p.id = b.link_product_id
WHERE b.active
ORDER BY b.sort_order, b.id`)
	if err != nil {
		return HomepageBlock{}, fmt.Errorf("banners: %w", err)
	}
	defer rows.Close()

	banners := []Banner{}
	for rows.Next() {
		var b Banner
		if err := rows.Scan(&b.ID, &b.Title, &b.ImageURL, &b.ProductSlug); err != nil {
			return HomepageBlock{}, fmt.Errorf("banners: %w", err)
		}
		banners = append(banners, b)
	}
	if err := rows.Err(); err != nil {
		return HomepageBlock{}, fmt.Errorf("banners: %w", err)
	}

	return HomepageBlock{ID: "hero", Type: "banner_carousel", Banners: banners}, nil
}

// bestSellersBlock: products ranked by paid units sold (all time), only those with stock
// so every card is buyable. Ties: cheapest first, then id.
func (a *app) bestSellersBlock(ctx context.Context) (HomepageBlock, error) {
	rows, err := a.db.Query(ctx, `
SELECT `+productCardColumns+`
FROM (
    SELECT so.product_id, count(*) AS sold
    FROM order_items oi
    JOIN orders ord ON ord.id = oi.order_id AND ord.status = 'paid'
    JOIN offers so  ON so.id = oi.offer_id
    GROUP BY so.product_id
) sales
JOIN products p ON p.id = sales.product_id`+bestOfferJoin+`
WHERE best.price IS NOT NULL
ORDER BY sales.sold DESC, best.price, p.id
LIMIT $1`, homepageRowSize)
	if err != nil {
		return HomepageBlock{}, fmt.Errorf("best sellers: %w", err)
	}
	products, err := scanProductCards(rows)
	if err != nil {
		return HomepageBlock{}, fmt.Errorf("best sellers: %w", err)
	}

	title := "Best sellers"
	return HomepageBlock{ID: "best_sellers", Type: "product_row", Title: &title, Products: products}, nil
}

// dealsBlock: products whose card offer (cheapest with stock) is discounted, biggest
// discount first. The deal must be on that offer, or the badge would show a price
// the buyer can't get.
func (a *app) dealsBlock(ctx context.Context) (HomepageBlock, error) {
	rows, err := a.db.Query(ctx, `
SELECT `+productCardColumns+productListFrom+`
WHERE best.compare_at_price IS NOT NULL
ORDER BY (1 - best.price / best.compare_at_price) DESC, best.price, p.id
LIMIT $1`, homepageRowSize)
	if err != nil {
		return HomepageBlock{}, fmt.Errorf("deals: %w", err)
	}
	products, err := scanProductCards(rows)
	if err != nil {
		return HomepageBlock{}, fmt.Errorf("deals: %w", err)
	}

	title := "Deals"
	return HomepageBlock{ID: "deals", Type: "product_row", Title: &title, Products: products}, nil
}
