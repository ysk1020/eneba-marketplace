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

// ProductList is the GET /products response: one page of cards plus paging info.
type ProductList struct {
	Items      []ProductCard `json:"items"`
	Page       int           `json:"page"`
	PageSize   int           `json:"page_size"`
	Total      int           `json:"total"`
	TotalPages int           `json:"total_pages"`
}
