import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useHotelServices } from '../hooks/useHotelServices'
import { LoadingState } from '../components/shared/LoadingState'
import { ErrorState } from '../components/shared/ErrorState'
import { EmptyState } from '../components/shared/EmptyState'

type FilterTab = 'all' | 'service' | 'facility'

export function ServicesPage() {
  const { t, i18n } = useTranslation()
  const { services, loading, error, refetch } = useHotelServices()
  const [activeTab, setActiveTab] = useState<FilterTab>('all')

  const activeLang = i18n.language

  // Separate services & facilities from policies
  const amenitiesAndFacilities = services.filter(
    (s) => s.category === 'service' || s.category === 'facility'
  )
  const policies = services.filter((s) => s.category === 'policy')

  // Filter based on active tab
  const filteredItems = amenitiesAndFacilities.filter((item) => {
    if (activeTab === 'all') return true
    return item.category === activeTab
  })

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-16">
      {/* ── HEADER ── */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <h1 className="text-3xl sm:text-4xl font-bold text-primary">
          {t('services.pageTitle')}
        </h1>
        <p className="text-muted text-sm sm:text-base">
          {t('services.pageSubtitle')}
        </p>
      </div>

      {loading ? (
        <div className="py-20 bg-surface rounded-2xl border border-border">
          <LoadingState message={t('components.loading')} />
        </div>
      ) : error ? (
        <div className="py-12 bg-surface rounded-2xl border border-border">
          <ErrorState
            title={t('components.error')}
            description={error}
            onRetry={refetch}
          />
        </div>
      ) : services.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-border">
          <EmptyState
            title={t('services.emptyStateTitle')}
            description={t('services.emptyStateDesc')}
          />
        </div>
      ) : (
        <>
          {/* ── SERVICES & FACILITIES SECTION ── */}
          <section className="space-y-8">
            {/* Filter Tabs */}
            <div className="flex items-center justify-center">
              <div className="inline-flex p-1 rounded-xl bg-background border border-border shadow-inner">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className={`px-5 py-2 text-sm font-semibold rounded-lg transition-colors ${
                    activeTab === 'all'
                      ? 'bg-surface text-primary shadow-sm'
                      : 'text-muted hover:text-text'
                  }`}
                >
                  {t('services.tabAll')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('service')}
                  className={`px-5 py-2 text-sm font-semibold rounded-lg transition-colors ${
                    activeTab === 'service'
                      ? 'bg-surface text-primary shadow-sm'
                      : 'text-muted hover:text-text'
                  }`}
                >
                  {t('services.tabServices')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('facility')}
                  className={`px-5 py-2 text-sm font-semibold rounded-lg transition-colors ${
                    activeTab === 'facility'
                      ? 'bg-surface text-primary shadow-sm'
                      : 'text-muted hover:text-text'
                  }`}
                >
                  {t('services.tabFacilities')}
                </button>
              </div>
            </div>

            {/* Items Grid */}
            {filteredItems.length === 0 ? (
              <div className="py-12 bg-surface rounded-2xl border border-border">
                <EmptyState
                  title={t('services.emptyStateTitle')}
                  description={t('services.emptyStateDesc')}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredItems.map((item) => {
                  const name =
                    activeLang === 'ar' && item.name_ar
                      ? item.name_ar
                      : item.name_en
                  const description =
                    activeLang === 'ar' && item.description_ar
                      ? item.description_ar
                      : item.description_en

                  return (
                    <div
                      key={item.id}
                      className="bg-surface rounded-2xl border border-border p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-6"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="w-12 h-12 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center text-xl">
                            {item.category === 'facility' ? '🏛️' : '🛎️'}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                              item.category === 'facility'
                                ? 'bg-secondary/10 text-secondary'
                                : 'bg-primary/10 text-primary'
                            }`}
                          >
                            {item.category === 'facility'
                              ? t('services.categoryFacility')
                              : t('services.categoryService')}
                          </span>
                        </div>

                        <h3 className="text-xl font-bold text-text">{name}</h3>

                        {description && (
                          <p className="text-sm text-muted leading-relaxed">
                            {description}
                          </p>
                        )}
                      </div>

                      {item.hours && (
                        <div className="pt-4 border-t border-border flex items-center gap-2 text-xs font-medium text-muted">
                          <span>🕒</span>
                          <span>
                            {t('services.operatingHours', { hours: item.hours })}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* ── HOTEL POLICIES SECTION ── */}
          {policies.length > 0 && (
            <section className="pt-8 border-t border-border space-y-6">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-primary">
                  {t('services.policiesTitle')}
                </h2>
                <p className="text-muted text-sm">
                  {t('services.policiesSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {policies.map((policy) => {
                  const title =
                    activeLang === 'ar' && policy.name_ar
                      ? policy.name_ar
                      : policy.name_en
                  const description =
                    activeLang === 'ar' && policy.description_ar
                      ? policy.description_ar
                      : policy.description_en

                  return (
                    <div
                      key={policy.id}
                      className="bg-surface rounded-xl border border-border p-5 shadow-sm space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-secondary font-bold">📋</span>
                        <h4 className="font-semibold text-text text-base">
                          {title}
                        </h4>
                      </div>

                      {description && (
                        <p className="text-sm text-muted leading-relaxed ps-6">
                          {description}
                        </p>
                      )}

                      {policy.hours && (
                        <p className="text-xs text-muted ps-6 pt-1">
                          {t('services.operatingHours', { hours: policy.hours })}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
