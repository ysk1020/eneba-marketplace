import type { ComponentType } from 'react'
import type { HomepageBlock } from '../../types/api'
import { BannerCarousel } from './BannerCarousel'
import { ProductRow } from './ProductRow'

type BlockType = HomepageBlock['type']
type BlockOf<K extends BlockType> = Extract<HomepageBlock, { type: K }>

// Which component renders each block type. The mapped type makes TypeScript
// demand an entry for every type in the HomepageBlock union, and checks that
// each component accepts its own block shape. A new block type = one new
// component + one line here; HomePage itself never changes.
export const BLOCK_COMPONENTS: { [K in BlockType]: ComponentType<{ block: BlockOf<K> }> } = {
  banner_carousel: BannerCarousel,
  product_row: ProductRow,
}

// The backend may send a type this build doesn't know yet. Return null for
// those, so the page skips the block instead of crashing.
export function componentFor(type: string): ComponentType<{ block: HomepageBlock }> | null {
  if (!Object.hasOwn(BLOCK_COMPONENTS, type)) return null
  // Safe: the lookup key and the block's type are the same value, which
  // TypeScript can't connect on its own across a union.
  return BLOCK_COMPONENTS[type as BlockType] as ComponentType<{ block: HomepageBlock }>
}
