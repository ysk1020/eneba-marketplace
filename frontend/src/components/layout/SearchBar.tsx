import { useId, useState, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../../hooks/useApi'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import type { ProductList } from '../../types/api'
import styles from './SearchBar.module.css'
import { SearchDropdown } from './SearchDropdown'

// The API accepts 2–100 characters for q.
const MIN_QUERY = 2
const DEBOUNCE_MS = 300
const DROPDOWN_SIZE = 5

// Search as you type: once the text has been still for 300 ms, the top 5 matches
// show under the box. Enter opens the full results on the store.
export function SearchBar({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery)
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const dropdownId = useId()

  const trimmed = query.trim()
  const debounced = useDebouncedValue(trimmed, DEBOUNCE_MS)

  // null = no request. useApi aborts the previous request whenever the path
  // changes, so a slow answer for "cy" can never replace the one for "cyberpunk".
  const path =
    open && debounced.length >= MIN_QUERY
      ? `/products?${new URLSearchParams({ q: debounced, page_size: String(DROPDOWN_SIZE) })}`
      : null
  const { data, staleData, error, loading } = useApi<ProductList>(path)

  const showDropdown = open && trimmed.length >= MIN_QUERY
  // Still typing (the debounce hasn't fired) or waiting for the server.
  const pending = trimmed !== debounced || loading

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setOpen(false)
    navigate(trimmed === '' ? '/store' : `/store?${new URLSearchParams({ q: trimmed })}`)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') setOpen(false)
  }

  // Close when focus leaves the search box and its dropdown (Tab away, click elsewhere).
  function onBlur(e: FocusEvent<HTMLFormElement>) {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }

  function onPickProduct() {
    setOpen(false)
    setQuery('')
  }

  return (
    <form className={styles.form} role="search" onSubmit={onSubmit} onBlur={onBlur}>
      <SearchIcon />
      <input
        className={styles.input}
        type="search"
        name="q"
        placeholder="Search games, e.g. Cyberpunk"
        aria-label="Search games"
        aria-expanded={showDropdown}
        aria-controls={dropdownId}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        // The browser blocks a 1-character submit.
        minLength={MIN_QUERY}
        maxLength={100}
        autoComplete="off"
      />
      {showDropdown && (
        <SearchDropdown
          id={dropdownId}
          query={trimmed}
          // While the next results load, keep the previous ones (dimmed).
          results={data ?? (pending ? staleData : undefined)}
          pending={pending}
          failed={error !== undefined && !pending}
          onPick={onPickProduct}
          onSeeAll={() => setOpen(false)}
        />
      )}
    </form>
  )
}

function SearchIcon() {
  return (
    <svg className={styles.icon} width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
