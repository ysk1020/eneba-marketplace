import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import styles from './SearchBar.module.css'

// Enter opens the store filtered by the query. The search-as-you-type dropdown
// comes with the search deep dive.
export function SearchBar({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery)
  const navigate = useNavigate()

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const q = query.trim()
    navigate(q === '' ? '/store' : `/store?${new URLSearchParams({ q })}`)
  }

  return (
    <form className={styles.form} role="search" onSubmit={onSubmit}>
      <SearchIcon />
      <input
        className={styles.input}
        type="search"
        name="q"
        placeholder="Search games, e.g. Cyberpunk"
        aria-label="Search games"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // The API accepts 2–100 characters; the browser blocks a 1-character submit.
        minLength={2}
        maxLength={100}
        autoComplete="off"
      />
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
