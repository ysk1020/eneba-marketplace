package main

import (
	"context"
	"errors"
	"testing"
)

// These use fake builders, so they need no database.

func okBlock(id string) blockBuilder {
	return func(context.Context) (HomepageBlock, error) {
		return HomepageBlock{ID: id, Type: "product_row", Products: []ProductCard{{ID: 1}}}, nil
	}
}

func failingBlock(context.Context) (HomepageBlock, error) {
	return HomepageBlock{}, errors.New("query failed")
}

func emptyBlock(context.Context) (HomepageBlock, error) {
	return HomepageBlock{ID: "empty", Type: "product_row", Products: []ProductCard{}}, nil
}

func TestBuildHomepageSkipsFailedAndEmptyBlocks(t *testing.T) {
	blocks, err := buildHomepage(context.Background(), []blockBuilder{
		okBlock("first"), failingBlock, emptyBlock, okBlock("last"),
	})
	if err != nil {
		t.Fatalf("expected no error when some blocks succeed, got %v", err)
	}
	if len(blocks) != 2 || blocks[0].ID != "first" || blocks[1].ID != "last" {
		t.Fatalf("expected [first last] in order, got %+v", blocks)
	}
}

func TestBuildHomepageFailsWhenEveryBlockFails(t *testing.T) {
	if _, err := buildHomepage(context.Background(), []blockBuilder{failingBlock, failingBlock}); err == nil {
		t.Fatal("expected an error when every block fails")
	}
}

func TestBuildHomepageAllEmptyIsNotAnError(t *testing.T) {
	blocks, err := buildHomepage(context.Background(), []blockBuilder{emptyBlock})
	if err != nil || len(blocks) != 0 {
		t.Fatalf("expected no blocks and no error, got %+v, %v", blocks, err)
	}
}
