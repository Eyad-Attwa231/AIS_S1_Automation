import React from 'react'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from 'react-i18next'
import { LoadingState } from '../components/shared'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-3 border-b border-border last:border-0">
      <span className="text-sm font-medium text-muted w-36 shrink-0">{label}</span>
      <span className="text-sm font-mono text-text break-all bg-background px-2 py-1 rounded">
        {value ?? <span className="text-muted italic">null</span>}
      </span>
    </div>
  )
}

export function AuthDebugPage() {
  const { user, session, profile, guestId, loading } = useAuth()
  const { t } = useTranslation()

  if (loading) {
    return (
      <div className="py-20">
        <LoadingState message={t('components.loading')} />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-6">
        <span className="inline-block bg-amber-100 text-amber-800 text-xs font-semibold px-2.5 py-1 rounded-full mb-2">
          Developer Page
        </span>
        <h1 className="text-2xl font-bold text-primary">{t('pages.authDebug.title')}</h1>
        <p className="text-muted text-sm mt-1">{t('pages.authDebug.description')}</p>
      </div>

      <div className="space-y-6">
        {/* Auth User */}
        <section className="bg-surface rounded-2xl border border-border p-6 shadow-sm">
          <h2 className="text-base font-semibold text-primary mb-4 pb-2 border-b border-border flex items-center gap-2">
            <span>🔑</span> Supabase Auth
          </h2>
          <Row label="user.id" value={user?.id} />
          <Row label="user.email" value={user?.email} />
          <Row
            label="session"
            value={
              session ? (
                <span className="text-green-600 font-semibold">Active Session</span>
              ) : (
                <span className="text-red-500 font-semibold">No Session</span>
              )
            }
          />
        </section>

        {/* Profile */}
        <section className="bg-surface rounded-2xl border border-border p-6 shadow-sm">
          <h2 className="text-base font-semibold text-primary mb-4 pb-2 border-b border-border flex items-center gap-2">
            <span>👤</span> Table: <code className="text-xs font-bold text-secondary">profiles</code>
          </h2>
          <Row label="profile.id" value={profile?.id} />
          <Row label="full_name" value={profile?.full_name} />
          <Row label="phone" value={profile?.phone} />
          <Row
            label="role"
            value={
              profile?.role ? (
                <span className="px-2 py-0.5 rounded text-xs font-bold bg-primary/10 text-primary uppercase">
                  {profile.role}
                </span>
              ) : null
            }
          />
        </section>

        {/* Guest */}
        <section className="bg-surface rounded-2xl border border-border p-6 shadow-sm">
          <h2 className="text-base font-semibold text-primary mb-4 pb-2 border-b border-border flex items-center gap-2">
            <span>🏨</span> Table: <code className="text-xs font-bold text-secondary">guests</code>
          </h2>
          <Row label="guestId" value={guestId} />
        </section>
      </div>
    </div>
  )
}
