import { useState, useEffect, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { FormInput } from '../components/shared/FormInput'
import { Button } from '../components/shared/Button'

export function SignUpPage() {
  const { t } = useTranslation()
  const { signUp, user } = useAuth()
  const navigate = useNavigate()

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [guestError, setGuestError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true })
    }
  }, [user, navigate])

  const validate = (): boolean => {
    if (!fullName.trim()) {
      setError(t('auth.fullNameRequired'))
      return false
    }
    if (!email.trim()) {
      setError(t('auth.emailRequired'))
      return false
    }
    if (!password) {
      setError(t('auth.passwordRequired'))
      return false
    }
    if (password.length < 6) {
      setError(t('auth.passwordTooShort'))
      return false
    }
    if (password !== confirmPassword) {
      setError(t('auth.passwordMismatch'))
      return false
    }
    return true
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setProfileError(null)
    setGuestError(null)

    if (!validate()) return

    setLoading(true)
    const result = await signUp({
      email: email.trim(),
      password,
      fullName: fullName.trim(),
      phone: phone.trim() || undefined,
    })
    setLoading(false)

    if (result.error) {
      setError(result.error)
      return
    }

    if (result.profileError) {
      setProfileError(result.profileError)
    }
    if (result.guestError) {
      setGuestError(result.guestError)
    }

    setSuccess(true)
  }

  if (success) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="bg-surface rounded-2xl shadow-sm border border-border p-8 text-center">
            <div className="text-5xl mb-4">✅</div>
            <h2 className="text-xl font-bold text-primary mb-2">
              {t('auth.signUpSuccess')}
            </h2>

            {/* Display exact trigger errors if profile / guest creation failed */}
            {profileError && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 my-4 text-start">
                <p className="text-sm font-semibold text-amber-800">{t('auth.profileError')}</p>
                <p className="text-xs font-mono text-amber-900 mt-1">{profileError}</p>
                <p className="text-xs text-amber-700 mt-1">{t('auth.profileNotFound')}</p>
              </div>
            )}

            {guestError && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 my-4 text-start">
                <p className="text-sm font-semibold text-amber-800">{t('auth.guestError')}</p>
                <p className="text-xs font-mono text-amber-900 mt-1">{guestError}</p>
                <p className="text-xs text-amber-700 mt-1">{t('auth.guestNotFound')}</p>
              </div>
            )}

            <div className="mt-6">
              <Link
                to="/login"
                className="inline-block w-full text-center bg-primary text-white rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-primary/90 transition-colors"
              >
                {t('auth.loginLink')} →
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-surface rounded-2xl shadow-sm border border-border p-8">
          <div className="text-center mb-8">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">✍️</span>
            </div>
            <h1 className="text-2xl font-bold text-primary">{t('pages.signup.title')}</h1>
            <p className="text-sm text-muted mt-1">{t('pages.signup.description')}</p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <FormInput
              label={t('auth.fullName')}
              type="text"
              autoComplete="name"
              placeholder={t('auth.fullNamePlaceholder')}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading}
              required
            />

            <FormInput
              label={t('auth.phone')}
              type="tel"
              autoComplete="tel"
              placeholder={t('auth.phonePlaceholder')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={loading}
            />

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
              autoComplete="new-password"
              placeholder={t('auth.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />

            <FormInput
              label={t('auth.confirmPassword')}
              type="password"
              autoComplete="new-password"
              placeholder={t('auth.confirmPasswordPlaceholder')}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={loading}
              required
            />

            {error && (
              <div className="bg-red-50 border border-red-300 rounded-lg p-3 text-start">
                <p className="text-sm text-red-800">{error}</p>
              </div>
            )}

            <Button type="submit" variant="primary" fullWidth loading={loading}>
              {loading ? t('auth.signingUp') : t('auth.signUpButton')}
            </Button>
          </form>

          <p className="text-center text-sm text-muted mt-6">
            {t('auth.alreadyHaveAccount')}{' '}
            <Link to="/login" className="text-secondary font-medium hover:underline">
              {t('auth.loginLink')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
