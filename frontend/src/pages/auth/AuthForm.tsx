import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { login, register } from '../../api/auth'
import { safeNext, useSession } from '../../auth/session'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Notice } from '../../components/ui/Notice'
import styles from './AuthForm.module.css'

const MIN_PASSWORD = 8

// Login and register are the same form with a different endpoint and wording.
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const session = useSession()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = safeNext(searchParams.get('next'))
  const expired = searchParams.get('expired') === '1'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isLogin = mode === 'login'
  const title = isLogin ? 'Log in' : 'Create an account'

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    // Quick checks before the round trip; the server checks again and has the last word.
    if (!isLogin && password.length < MIN_PASSWORD) {
      setError(`The password must be at least ${MIN_PASSWORD} characters.`)
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await (isLogin ? login : register)({ email, password })
      navigate(next, { replace: true })
    } catch (err) {
      // The API's messages are written for users (docs/api.md): show them as they are.
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
      setSubmitting(false)
    }
  }

  // Keep ?next= when switching between login and register.
  const otherQuery = next === '/' ? '' : `?next=${encodeURIComponent(next)}`

  return (
    <div className={styles.page}>
      <title>{`${title} | keyshop`}</title>
      <form className={styles.card} onSubmit={onSubmit} noValidate>
        <h1 className={styles.title}>{title}</h1>

        {expired && !error && <Notice tone="info">Your session has expired. Please log in again.</Notice>}
        {next.startsWith('/checkout') && !expired && !error && (
          <Notice tone="info">Log in to finish your purchase. Your cart is saved.</Notice>
        )}
        {error && <Notice>{error}</Notice>}
        {session && !submitting && !expired && (
          <Notice tone="info">
            You're logged in as {session.user.email}. Logging in again switches account.
          </Notice>
        )}

        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          required
          minLength={isLogin ? undefined : MIN_PASSWORD}
          hint={isLogin ? undefined : `At least ${MIN_PASSWORD} characters.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <Button type="submit" disabled={submitting || email === '' || password === ''} className={styles.submit}>
          {submitting ? 'Please wait…' : title}
        </Button>

        <p className={styles.switch}>
          {isLogin ? 'New to keyshop? ' : 'Already have an account? '}
          <Link to={`${isLogin ? '/register' : '/login'}${otherQuery}`}>
            {isLogin ? 'Create an account' : 'Log in'}
          </Link>
        </p>
      </form>
    </div>
  )
}
