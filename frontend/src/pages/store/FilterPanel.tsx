import { useState, type FormEvent } from 'react'
import { PLATFORM_LABELS, PLATFORMS, REGION_LABELS, REGIONS } from '../../lib/labels'
import styles from './FilterPanel.module.css'

type Props = {
  platforms: string[]
  regions: string[]
  minPrice: string
  maxPrice: string
  showClear: boolean
  onToggle: (key: 'platform' | 'region', value: string) => void
  onPrice: (min: string, max: string) => void
  onClear: () => void
}

export function FilterPanel(props: Props) {
  const { platforms, regions, minPrice, maxPrice, showClear, onToggle, onPrice, onClear } = props

  return (
    <aside className={styles.panel} aria-label="Filters">
      <div className={styles.head}>
        <h2 className={styles.heading}>Filters</h2>
        {showClear && (
          <button type="button" className={styles.clear} onClick={onClear}>
            Clear all
          </button>
        )}
      </div>

      <CheckboxGroup
        legend="Platform"
        options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))}
        selected={platforms}
        onToggle={(v) => onToggle('platform', v)}
      />

      <CheckboxGroup
        legend="Region"
        options={REGIONS.map((r) => ({ value: r, label: REGION_LABELS[r] }))}
        selected={regions}
        onToggle={(v) => onToggle('region', v)}
      />

      {/* The key remounts the form when the URL's prices change (Back, Clear
          all), so the inputs never show a stale draft. */}
      <PriceFilter key={`${minPrice}|${maxPrice}`} min={minPrice} max={maxPrice} onApply={onPrice} />
    </aside>
  )
}

type CheckboxGroupProps = {
  legend: string
  options: { value: string; label: string }[]
  selected: string[]
  onToggle: (value: string) => void
}

function CheckboxGroup({ legend, options, selected, onToggle }: CheckboxGroupProps) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className={styles.option}>
          <input
            type="checkbox"
            checked={selected.includes(o.value)}
            onChange={() => onToggle(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  )
}

// The typed values are a draft in local state; they reach the URL (and the
// API) only on Enter or Apply, so typing "25" doesn't fire a request for "2".
function PriceFilter({ min, max, onApply }: { min: string; max: string; onApply: (min: string, max: string) => void }) {
  const [draftMin, setDraftMin] = useState(min)
  const [draftMax, setDraftMax] = useState(max)
  const changed = draftMin !== min || draftMax !== max

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onApply(draftMin.trim(), draftMax.trim())
  }

  return (
    <form className={styles.group} onSubmit={onSubmit}>
      <fieldset>
        <legend className={styles.legend}>Price (€)</legend>
        <div className={styles.priceRow}>
          <input
            className={styles.priceInput}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="Min"
            aria-label="Minimum price in euros"
            value={draftMin}
            onChange={(e) => setDraftMin(e.target.value)}
          />
          <span aria-hidden="true">–</span>
          <input
            className={styles.priceInput}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="Max"
            aria-label="Maximum price in euros"
            value={draftMax}
            onChange={(e) => setDraftMax(e.target.value)}
          />
        </div>
        <button type="submit" className={styles.apply} disabled={!changed}>
          Apply
        </button>
      </fieldset>
    </form>
  )
}
