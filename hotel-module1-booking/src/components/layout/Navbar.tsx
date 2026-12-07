import { useState, useRef, useEffect } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '../../hooks/useLanguage'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../shared/Button'

export function Navbar() {
  const { t } = useTranslation()
  const { isArabic, toggleLanguage } = useLanguage()
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSignOut = async () => {
    setDropdownOpen(false)
    setMobileOpen(false)
    await signOut()
    navigate('/')
  }

  const displayName = profile?.full_name || user?.email || ''

  const navLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/services', label: t('nav.services') },
    { to: '/book', label: t('nav.book') },
    { to: '/my-bookings', label: t('nav.myBookings') },
    { to: '/concierge', label: t('nav.concierge') },
  ]

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'text-sm font-medium transition-colors px-1 py-0.5 rounded whitespace-nowrap',
      isActive
        ? 'text-secondary border-b-2 border-secondary'
        : 'text-muted hover:text-text',
    ].join(' ')

  return (
    <header className="sticky top-0 z-40 bg-surface border-b border-border shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo */}
          <NavLink to="/" className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-white font-bold text-sm">
              H
            </span>
            <span className="font-bold text-primary text-lg hidden sm:block">Grand Hotel</span>
          </NavLink>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-6 flex-1 justify-center">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={linkClass}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Language toggle */}
            <button
              onClick={toggleLanguage}
              className="text-xs font-semibold text-muted hover:text-primary border border-border rounded-md px-2.5 py-1.5 transition-colors"
              title={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
            >
              {isArabic ? 'EN' : 'عر'}
            </button>

            {/* When Logged Out */}
            {!user ? (
              <div className="hidden sm:flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                  {t('nav.login')}
                </Button>
                <Button variant="primary" size="sm" onClick={() => navigate('/signup')}>
                  {t('nav.signup')}
                </Button>
              </div>
            ) : (
              /* When Logged In */
              <div className="relative hidden sm:block" ref={dropdownRef}>
                <button
                  onClick={() => setDropdownOpen((v) => !v)}
                  className="flex items-center gap-2 text-sm font-medium text-text hover:text-primary transition-colors px-2 py-1 rounded-lg hover:bg-background"
                >
                  <span className="w-7 h-7 rounded-full bg-secondary/20 text-secondary flex items-center justify-center font-semibold text-xs uppercase shrink-0">
                    {displayName.charAt(0) || 'U'}
                  </span>
                  <span className="max-w-[130px] truncate">{displayName}</span>
                  <span className="text-muted text-xs">{dropdownOpen ? '▲' : '▼'}</span>
                </button>

                {dropdownOpen && (
                  <div className="absolute end-0 top-full mt-1 w-52 bg-surface rounded-xl border border-border shadow-lg py-1 z-50">
                    <div className="px-3 py-2 border-b border-border">
                      <p className="text-xs text-muted">{t('auth.loggedInAs')}</p>
                      <p className="text-sm font-medium text-text truncate">{displayName}</p>
                      {profile?.role && (
                        <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                          {profile.role}
                        </span>
                      )}
                    </div>
                    <NavLink
                      to="/auth-debug"
                      onClick={() => setDropdownOpen(false)}
                      className="block px-3 py-2 text-xs text-muted hover:text-text hover:bg-background transition-colors"
                    >
                      🛠️ {t('pages.authDebug.title')}
                    </NavLink>
                    <button
                      onClick={handleSignOut}
                      className="w-full text-start px-3 py-2 text-sm text-danger hover:bg-danger/5 transition-colors border-t border-border"
                    >
                      {t('nav.logout')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Mobile menu toggle */}
            <button
              className="md:hidden p-2 text-muted hover:text-text"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={t('nav.menu')}
            >
              {mobileOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-surface border-t border-border px-4 pb-4">
          <nav className="flex flex-col gap-1 pt-3">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={linkClass}
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </NavLink>
            ))}

            <div className="pt-3 border-t border-border mt-2 flex flex-col gap-2">
              {!user ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      setMobileOpen(false)
                      navigate('/login')
                    }}
                  >
                    {t('nav.login')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      setMobileOpen(false)
                      navigate('/signup')
                    }}
                  >
                    {t('nav.signup')}
                  </Button>
                </>
              ) : (
                <>
                  <div className="px-1 py-1">
                    <p className="text-xs text-muted">{t('auth.loggedInAs')}</p>
                    <p className="text-sm font-semibold text-text truncate">{displayName}</p>
                    {profile?.role && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                        {profile.role}
                      </span>
                    )}
                  </div>
                  <NavLink
                    to="/auth-debug"
                    onClick={() => setMobileOpen(false)}
                    className="text-xs text-muted hover:text-text py-1 px-1"
                  >
                    🛠️ {t('pages.authDebug.title')}
                  </NavLink>
                  <Button variant="danger" size="sm" fullWidth onClick={handleSignOut}>
                    {t('nav.logout')}
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
