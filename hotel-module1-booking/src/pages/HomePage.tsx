import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useRooms } from '../hooks/useRooms'
import { useHotelServices } from '../hooks/useHotelServices'
import { useCurrentBooking } from '../hooks/useCurrentBooking'
import { StatusBadge } from '../components/shared/StatusBadge'
import { LoadingState } from '../components/shared/LoadingState'
import { ErrorState } from '../components/shared/ErrorState'
import { EmptyState } from '../components/shared/EmptyState'
import { Button } from '../components/shared/Button'
import { formatPrice, formatDate, nightsBetween } from '../lib/format'

export function HomePage() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const navigate = useNavigate()

  const {
    roomTypes,
    loading: roomsLoading,
    error: roomsError,
    refetch: refetchRooms,
  } = useRooms()

  const {
    services,
    loading: servicesLoading,
    error: servicesError,
    refetch: refetchServices,
  } = useHotelServices()

  const {
    booking,
    loading: bookingLoading,
    error: bookingError,
    refetch: refetchBooking,
  } = useCurrentBooking()

  // Filter 3 or 4 services/facilities for preview
  const previewServices = services
    .filter((s) => s.category === 'service' || s.category === 'facility')
    .slice(0, 4)

  const activeLang = i18n.language

  return (
    <div className="space-y-16 pb-20">
      {/* ── 1. HERO SECTION ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary via-[#1c3e61] to-[#12283e] text-white py-20 sm:py-28 px-4 sm:px-6 lg:px-8">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

        <div className="relative max-w-4xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm text-xs font-medium tracking-wide text-white/90 uppercase border border-white/15">
            <span>✨</span>
            <span>{t('home.heroTag')}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-tight">
            {t('home.heroTitle')}
          </h1>

          <p className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed">
            {t('home.heroDescription')}
          </p>

          <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
            <Button
              variant="secondary"
              size="lg"
              onClick={() => navigate('/book')}
              className="shadow-lg hover:shadow-xl transition-shadow"
            >
              {t('home.bookRoom')}
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => navigate('/services')}
              className="bg-white/10 text-white border-white/30 hover:bg-white/20"
            >
              {t('home.exploreServices')}
            </Button>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* ── 2. "YOUR BOOKING" CARD (Only logged in + has current booking) ── */}
        {user && (
          <section>
            {bookingLoading ? (
              <div className="bg-surface rounded-2xl border border-border p-6 shadow-sm">
                <LoadingState message={t('components.loading')} />
              </div>
            ) : bookingError ? (
              <div className="bg-surface rounded-2xl border border-border p-6 shadow-sm">
                <ErrorState
                  title={t('components.error')}
                  description={bookingError}
                  onRetry={refetchBooking}
                />
              </div>
            ) : booking ? (
              <div className="bg-gradient-to-r from-secondary/10 via-primary/5 to-surface rounded-2xl border border-secondary/30 p-6 sm:p-8 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-secondary bg-secondary/15 px-2.5 py-1 rounded-md">
                        {t('home.yourBooking')}
                      </span>
                      <StatusBadge status={booking.status} />
                    </div>

                    <h2 className="text-xl sm:text-2xl font-bold text-primary">
                      {booking.room?.room_type || 'Room'}{' '}
                      {booking.room?.room_number && (
                        <span className="text-muted font-normal">
                          (#{booking.room.room_number})
                        </span>
                      )}
                    </h2>

                    <div className="flex flex-wrap gap-y-2 gap-x-6 text-sm text-muted">
                      <div>
                        <span className="font-medium text-text">{t('home.dates')}:</span>{' '}
                        {formatDate(booking.check_in, activeLang)} –{' '}
                        {formatDate(booking.check_out, activeLang)}
                      </div>
                      <div>
                        <span className="font-medium text-text">{t('home.duration')}:</span>{' '}
                        {nightsBetween(booking.check_in, booking.check_out)}{' '}
                        {t('home.nights', {
                          count: nightsBetween(booking.check_in, booking.check_out),
                          defaultValue: 'nights',
                        })}
                      </div>
                      {booking.total_price !== null && booking.total_price > 0 && (
                        <div>
                          <span className="font-medium text-text">{t('home.total')}:</span>{' '}
                          <span className="font-bold text-primary">
                            {formatPrice(booking.total_price)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0">
                    <Button
                      variant="primary"
                      onClick={() => navigate('/my-bookings')}
                    >
                      {t('home.viewBooking')} →
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        )}

        {/* ── 3. FEATURED ROOM TYPES ── */}
        <section className="space-y-6">
          <div className="text-start">
            <h2 className="text-2xl sm:text-3xl font-bold text-primary">
              {t('home.featuredRooms')}
            </h2>
            <p className="text-muted mt-1 text-sm sm:text-base">
              {t('home.featuredRoomsSubtitle')}
            </p>
          </div>

          {roomsLoading ? (
            <div className="py-12 bg-surface rounded-2xl border border-border">
              <LoadingState message={t('components.loading')} />
            </div>
          ) : roomsError ? (
            <div className="py-8 bg-surface rounded-2xl border border-border">
              <ErrorState
                title={t('components.error')}
                description={roomsError}
                onRetry={refetchRooms}
              />
            </div>
          ) : roomTypes.length === 0 ? (
            <div className="bg-surface rounded-2xl border border-border">
              <EmptyState
                title={t('home.emptyRooms')}
                description={t('home.emptyRoomsDesc')}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {roomTypes.map((rt) => (
                <div
                  key={rt.room_type}
                  className="bg-surface rounded-2xl border border-border shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow"
                >
                  {/* Visual card header (Tasteful gradient with room icon) */}
                  <div className="h-44 bg-gradient-to-tr from-primary via-[#214368] to-secondary flex flex-col justify-between p-6 text-white relative">
                    <div className="flex justify-between items-start">
                      <span className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center text-xl">
                        🛏️
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-sm">
                        {t('home.maxCapacity', { count: rt.maxCapacity })}
                      </span>
                    </div>
                    <div>
                      {/* Room type stays in English in both languages */}
                      <h3 className="text-2xl font-bold tracking-tight text-white">
                        {rt.room_type}
                      </h3>
                      <p className="text-xs text-white/80 mt-0.5">
                        {t('home.roomsCount', { count: rt.count })}
                      </p>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-6 flex-1 flex flex-col justify-between gap-6">
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted uppercase tracking-wider">
                        Starting Rate
                      </p>
                      <p className="text-2xl font-bold text-primary">
                        {formatPrice(rt.minPrice)}
                        <span className="text-xs font-normal text-muted ms-1">
                          / night
                        </span>
                      </p>
                    </div>

                    <Button
                      variant="primary"
                      fullWidth
                      onClick={() => navigate(`/book?type=${encodeURIComponent(rt.room_type)}`)}
                    >
                      {t('home.bookThisType')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── 4. SERVICES PREVIEW ── */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-primary">
                {t('home.servicesPreview')}
              </h2>
              <p className="text-muted mt-1 text-sm sm:text-base">
                {t('home.servicesPreviewSubtitle')}
              </p>
            </div>
            <Link
              to="/services"
              className="text-secondary font-semibold hover:underline text-sm inline-flex items-center gap-1"
            >
              {t('home.viewAllServices')} →
            </Link>
          </div>

          {servicesLoading ? (
            <div className="py-12 bg-surface rounded-2xl border border-border">
              <LoadingState message={t('components.loading')} />
            </div>
          ) : servicesError ? (
            <div className="py-8 bg-surface rounded-2xl border border-border">
              <ErrorState
                title={t('components.error')}
                description={servicesError}
                onRetry={refetchServices}
              />
            </div>
          ) : previewServices.length === 0 ? (
            <div className="bg-surface rounded-2xl border border-border">
              <EmptyState
                title={t('home.emptyServices')}
                description={t('home.emptyServicesDesc')}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {previewServices.map((svc) => {
                const name =
                  activeLang === 'ar' && svc.name_ar ? svc.name_ar : svc.name_en
                const description =
                  activeLang === 'ar' && svc.description_ar
                    ? svc.description_ar
                    : svc.description_en

                return (
                  <div
                    key={svc.id}
                    className="bg-surface rounded-2xl border border-border p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="w-10 h-10 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center text-lg">
                          {svc.category === 'facility' ? '🏛️' : '🛎️'}
                        </span>
                        <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-background text-muted border border-border">
                          {svc.category === 'facility'
                            ? t('services.categoryFacility')
                            : t('services.categoryService')}
                        </span>
                      </div>

                      <h4 className="font-bold text-text text-base line-clamp-1">
                        {name}
                      </h4>

                      {description && (
                        <p className="text-xs text-muted line-clamp-2 leading-relaxed">
                          {description}
                        </p>
                      )}
                    </div>

                    {svc.hours && (
                      <p className="text-[11px] text-muted font-medium pt-2 border-t border-border flex items-center gap-1.5">
                        <span>🕒</span>
                        <span className="truncate">{svc.hours}</span>
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* ── 5. AI CONCIERGE CARD ── */}
        <section>
          <div className="bg-gradient-to-br from-primary to-[#214368] rounded-2xl p-8 sm:p-10 shadow-lg text-white overflow-hidden relative">
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
            <div className="relative flex flex-col sm:flex-row items-center justify-between gap-8">
              <div className="flex items-start gap-5 text-start">
                <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center text-3xl shrink-0">
                  🤖
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white mb-1">
                    {t('concierge.homeCardTitle')}
                  </h2>
                  <p className="text-sm text-white/80 max-w-sm leading-relaxed">
                    {t('concierge.homeCardDesc')}
                  </p>
                </div>
              </div>

              {user ? (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => navigate('/concierge')}
                  className="bg-white/15 text-white border-white/40 hover:bg-white/25 shrink-0"
                >
                  {t('concierge.homeCardButton')} →
                </Button>
              ) : (
                <div className="text-center shrink-0 space-y-2">
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() =>
                      navigate('/login', { state: { from: { pathname: '/concierge' } } })
                    }
                    className="bg-white/15 text-white border-white/40 hover:bg-white/25"
                  >
                    {t('concierge.homeCardButton')} →
                  </Button>
                  <p className="text-xs text-white/60">{t('concierge.homeCardLoginNote')}</p>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
