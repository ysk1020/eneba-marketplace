import { useEffect, useState } from 'react'

// Returns `value`, but only once it has stopped changing for `delayMs`. Every
// change restarts the timer, so typing "cyberpunk" quickly gives one update,
// not nine.
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
