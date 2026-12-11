package main

import "time"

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
	DiscountPercent     *int    `json:"discount_percent"` // nil when not on deal
	OfferCount          int     `json:"offer_count"`
}

// Banner is one slide of the homepage hero. ProductSlug is nil when the banner
// doesn't link to a product.
type Banner struct {
	ID          int64   `json:"id"`
	Title       string  `json:"title"`
	ImageURL    string  `json:"image_url"`
	ProductSlug *string `json:"product_slug"`
}

// HomepageBlock is one section of the homepage. Type tells the frontend which component
// renders it; only the field for that type is filled (banners or products).
type HomepageBlock struct {
	ID       string        `json:"id"`
	Type     string        `json:"type"`
	Title    *string       `json:"title"`
	Banners  []Banner      `json:"banners,omitempty"`
	Products []ProductCard `json:"products,omitempty"`
}

// Homepage is the GET /homepage response: blocks in display order.
type Homepage struct {
	Blocks []HomepageBlock `json:"blocks"`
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

// User is the public view of an account. The password hash never leaves the database layer.
type User struct {
	ID        int64     `json:"id"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"created_at"`
}

// AuthResponse is returned by register and login: the token the frontend sends as
// "Authorization: Bearer <token>", plus who it belongs to.
type AuthResponse struct {
	Token string `json:"token"`
	User  User   `json:"user"`
}

// OrderProduct is the part of the product an order line shows and links to.
type OrderProduct struct {
	Name          string  `json:"name"`
	Slug          string  `json:"slug"`
	Platform      string  `json:"platform"`
	Region        string  `json:"region"`
	CoverImageURL *string `json:"cover_image_url"`
}

// OrderItem is one key bought. PriceCents is the price copied at purchase, not
// the offer's current price. KeyCode is nil only if an item somehow has no key,
// which checkout's transaction prevents for its own orders.
type OrderItem struct {
	ID         int64        `json:"id"`
	OfferID    int64        `json:"offer_id"`
	SellerName string       `json:"seller_name"`
	PriceCents int64        `json:"price_cents"`
	KeyCode    *string      `json:"key_code"`
	Product    OrderProduct `json:"product"`
}

// Order is one checkout: POST /orders, GET /orders/{id} and each entry of GET /orders.
type Order struct {
	ID         int64       `json:"id"`
	Status     string      `json:"status"`
	TotalCents int64       `json:"total_cents"`
	CreatedAt  time.Time   `json:"created_at"`
	Items      []OrderItem `json:"items"`
}

// ProductList is the GET /products response: one page of cards plus paging info.
type ProductList struct {
	Items      []ProductCard `json:"items"`
	Page       int           `json:"page"`
	PageSize   int           `json:"page_size"`
	Total      int           `json:"total"`
	TotalPages int           `json:"total_pages"`
}
