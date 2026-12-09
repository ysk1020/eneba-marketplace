import { PLATFORMS, REGIONS } from '../../lib/labels'
import type { Platform, Region } from '../../types/api'

export type SortOption = 'relevance' | 'newest' | 'price_asc' | 'price_desc'

export const SORT_LABELS: Record<SortOption, string> = {
  relevance: 'Best match',
  newest: 'Newest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
}

// The store's state, read from the URL. URL values are strings that anyone can
// edit by hand, so each one is parsed and checked here. The backend validates
// them again and answers 400 to anything it rejects.
export type StoreState = {
  q: string
  platforms: Platform[]
  regions: Region[]
  minPrice: string
  maxPrice: string
  sort: SortOption
  page: number
}

export function readStoreState(params: URLSearchParams): StoreState {
  const q = params.get('q') ?? ''
  const sortParam = params.get('sort')
  // Same default as the API: relevance when searching, newest otherwise.
  const sort: SortOption = isSort(sortParam) ? sortParam : q ? 'relevance' : 'newest'
  const page = Number(params.get('page'))

  return {
    q,
    platforms: params.getAll('platform').filter((p): p is Platform => PLATFORMS.includes(p as Platform)),
    regions: params.getAll('region').filter((r): r is Region => REGIONS.includes(r as Region)),
    minPrice: params.get('min_price') ?? '',
    maxPrice: params.get('max_price') ?? '',
    sort,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  }
}

function isSort(value: string | null): value is SortOption {
  return value !== null && value in SORT_LABELS
}

export function hasActiveFilters(s: StoreState): boolean {
  return s.platforms.length > 0 || s.regions.length > 0 || s.minPrice !== '' || s.maxPrice !== ''
}
