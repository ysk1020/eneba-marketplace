import type { HomepageBlock } from '../../types/api'
import { ProductCard } from '../product/ProductCard'
import styles from './ProductRow.module.css'

type Props = { block: Extract<HomepageBlock, { type: 'product_row' }> }

export function ProductRow({ block }: Props) {
  if (block.products.length === 0) return null

  return (
    <section className={styles.section} aria-label={block.title ?? undefined}>
      {block.title && <h2 className={styles.title}>{block.title}</h2>}
      <ul className={styles.row}>
        {block.products.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  )
}
