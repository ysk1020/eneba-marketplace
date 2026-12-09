package main

// ProductCard is one product in the store list. Prices are integer cents so the
// frontend never does float math on money. A nil price means no seller has stock.
type ProductCard struct {
	ID                  int64   `json:"id"`
	Slug                string  `json:"slug"`
	Name                string  `json:"name"`
	Platform            string  `json:"platform"`
	Region              string  `json:"region"`
	Genre               string  `json:"genre"`
	CoverImageURL       *string `json:"cover_image_url"`
	PriceCents          *int64  `json:"price_cents"`
	CompareAtPriceCents *int64  `json:"compare_at_price_cents"`
	OfferCount          int     `json:"offer_count"`
}

// Seller is shown on each offer so the buyer can compare who they buy from.
type Seller struct {
	ID     int64   `json:"id"`
	Name   string  `json:"name"`
	Rating float64 `json:"rating"`
}

// Offer is one seller's listing on the product page. KeysLeft 0 means sold out;
// the frontend shows it disabled.
type Offer struct {
	ID                  int64  `json:"id"`
	Seller              Seller `json:"seller"`
	PriceCents          int64  `json:"price_cents"`
	CompareAtPriceCents *int64 `json:"compare_at_price_cents"`
	KeysLeft            int    `json:"keys_left"`
}

// ProductDetail is the GET /products/{slug} response. Offers are ordered in-stock
// first, cheapest first, so the first offer with keys is the price the store card shows.
type ProductDetail struct {
	ID            int64   `json:"id"`
	Slug          string  `json:"slug"`
	Name          string  `json:"name"`
	Description   string  `json:"description"`
	Platform      string  `json:"platform"`
	Region        string  `json:"region"`
	Genre         string  `json:"genre"`
	CoverImageURL *string `json:"cover_image_url"`
	Offers        []Offer `json:"offers"`
}

// ProductList is the GET /products response: one page of cards plus paging info.
type ProductList struct {
	Items      []ProductCard `json:"items"`
	Page       int           `json:"page"`
	PageSize   int           `json:"page_size"`
	Total      int           `json:"total"`
	TotalPages int           `json:"total_pages"`
}
