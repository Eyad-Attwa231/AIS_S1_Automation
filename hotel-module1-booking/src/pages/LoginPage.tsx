import { useState, useEffect, type FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { FormInput } from '../components/shared/FormInput'
import { Button } from '../components/shared/Button'

export function LoginPage() {
  const { t } = useTranslation()
  const { signIn, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const from = (location.state as { from?: { pathname: string } })?.from?.pathname ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [rawError, setRawError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      navigate(from, { replace: true })
    }
  }, [user, navigate, from])

  const validate = (): boolean => {
    if (!email.trim()) {
      setErrorMessage(t('auth.emailRequired'))
      return false
    }
    if (!password) {
      setErrorMessage(t('auth.passwordRequired'))
      return false
    }
    return true
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setRawError(null)

    if (!validate()) return

    setLoading(true)
    const { error } = await signIn(email.trim(), password)
    setLoading(false)

    if (error) {
      setRawError(error)
      setErrorMessage(error)
      return
    }

    navigate(from, { replace: true })
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-surface rounded-2xl shadow-sm border border-border p-8">
          <div className="text-center mb-8">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">🔐</span>
            </div>
            <h1 className="text-2xl font-bold text-primary">{t('pages.login.title')}</h1>
            <p className="text-sm text-muted mt-1">{t('pages.login.description')}</p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <FormInput
              label={t('auth.email')}
              type="email"
              autoComplete="email"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              required
            />

            <FormInput
              label={t('auth.password')}
              type="password"
              autoComplete="current-password"
              placeholder={t('auth.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />

            {errorMessage && (
              <div className="bg-red-50 border border-red-300 rounded-lg p-3 text-start">
                <p className="text-sm text-red-800 font-semibold">{errorMessage}</p>
                {rawError && rawError !== errorMessage && (
                  <p className="text-xs text-red-600 mt-1 font-mono">{rawError}</p>
                )}
              </div>
            )}

            <Button type="submit" variant="primary" fullWidth loading={loading}>
              {loading ? t('auth.loggingIn') : t('auth.loginButton')}
            </Button>
          </form>

          <p className="text-center text-sm text-muted mt-6">
            {t('auth.noAccount')}{' '}
            <Link to="/signup" className="text-secondary font-medium hover:underline">
              {t('auth.signUpLink')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
