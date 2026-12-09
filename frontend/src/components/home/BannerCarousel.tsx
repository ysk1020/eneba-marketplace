import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Banner, HomepageBlock } from '../../types/api'
import styles from './BannerCarousel.module.css'

const AUTO_ADVANCE_MS = 6_000

type Props = { block: Extract<HomepageBlock, { type: 'banner_carousel' }> }

export function BannerCarousel({ block }: Props) {
  const { banners } = block
  const [index, setIndex] = useState(0)
  const count = banners.length

  // Restarts on every change of slide, so a click on an arrow or dot gives the
  // new slide its full time instead of jumping again a moment later.
  useEffect(() => {
    if (count < 2) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), AUTO_ADVANCE_MS)
    return () => clearTimeout(timer)
  }, [index, count])

  if (count === 0) return null
  const current = index % count // stays valid if the list ever shrinks

  return (
    <section className={styles.carousel} aria-roledescription="carousel" aria-label={block.title ?? 'Featured'}>
      <BannerSlide banner={banners[current]} />

      {count > 1 && (
        <>
          <button
            type="button"
            className={`${styles.arrow} ${styles.prev}`}
            aria-label="Previous banner"
            onClick={() => setIndex((current - 1 + count) % count)}
          >
            ‹
          </button>
          <button
            type="button"
            className={`${styles.arrow} ${styles.next}`}
            aria-label="Next banner"
            onClick={() => setIndex((current + 1) % count)}
          >
            ›
          </button>
          <div className={styles.dots}>
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                className={`${styles.dot} ${i === current ? styles.dotActive : ''}`}
                aria-label={`Show banner ${i + 1}: ${b.title}`}
                aria-current={i === current}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

// product_slug is null for banners that don't link anywhere (docs/api.md).
function BannerSlide({ banner }: { banner: Banner }) {
  const content = (
    <>
      <img src={banner.image_url} alt="" className={styles.image} />
      <div className={styles.caption}>
        <p className={styles.title}>{banner.title}</p>
        {banner.product_slug && <span className={styles.cta}>View offers</span>}
      </div>
    </>
  )

  return banner.product_slug ? (
    <Link to={`/product/${banner.product_slug}`} className={styles.slide}>
      {content}
    </Link>
  ) : (
    <div className={styles.slide}>{content}</div>
  )
}
