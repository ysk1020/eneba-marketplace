import { HOMEPAGE_PATH } from '../api/homepage'
import { componentFor } from '../components/home/blocks'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { useApi } from '../hooks/useApi'
import type { Homepage } from '../types/api'
import styles from './HomePage.module.css'

// Renders whatever blocks the backend sends, in its order. Nothing about which
// games appear is decided here.
export function HomePage() {
  const { data, error, loading, slow, reload } = useApi<Homepage>(HOMEPAGE_PATH)

  if (loading) return <LoadingState slow={slow} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return null

  return (
    <div className={styles.blocks}>
      <h1 className="visually-hidden">keyshop: game keys from trusted sellers</h1>
      {data.blocks.map((block) => {
        const Block = componentFor(block.type)
        if (Block === null) {
          if (import.meta.env.DEV) console.warn(`Skipping unknown homepage block type "${block.type}"`)
          return null
        }
        return <Block key={block.id} block={block} />
      })}
    </div>
  )
}
