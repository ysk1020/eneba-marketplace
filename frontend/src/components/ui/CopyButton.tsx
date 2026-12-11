import { useEffect, useState } from 'react'
import styles from './CopyButton.module.css'

const COPIED_FEEDBACK_MS = 1_500

// Copies `text` to the clipboard and says so for a moment.
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), COPIED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      // No permission or no clipboard API: the key is still on screen to select.
      setState('failed')
    }
  }

  return (
    <button type="button" className={styles.button} onClick={copy} aria-label={`Copy ${label}`}>
      <span aria-live="polite">{state === 'copied' ? 'Copied ✓' : state === 'failed' ? 'Copy failed' : 'Copy'}</span>
    </button>
  )
}
