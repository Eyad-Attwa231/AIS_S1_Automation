import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useMyBookings, type BookingWithRoom } from '../hooks/useMyBookings'
import { Button } from '../components/shared/Button'
import { StatusBadge } from '../components/shared/StatusBadge'
import { LoadingState } from '../components/shared/LoadingState'
import { ErrorState } from '../components/shared/ErrorState'
import { EmptyState } from '../components/shared/EmptyState'
import { Modal } from '../components/shared/Modal'
import { ConfirmDialog } from '../components/shared/ConfirmDialog'
import { formatPrice, formatDate, nightsBetween } from '../lib/format'

type TabType = 'upcoming' | 'past'

export function MyBookingsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { bookings, loading, error, refetch } = useMyBookings()

  const [activeTab, setActiveTab] = useState<TabType>('upcoming')
  const [selectedBooking, setSelectedBooking] = useState<BookingWithRoom | null>(null)

  // Cancel flow
  const [bookingToCancel, setBookingToCancel] = useState<BookingWithRoom | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelErrorMessage, setCancelErrorMessage] = useState<string | null>(null)
  const [cancelRawError, setCancelRawError] = useState<string | null>(null)

  const activeLang = i18n.language
  const todayStr = new Date().toISOString().split('T')[0]

  // Separate bookings into upcoming vs past
  const { upcomingBookings, pastBookings } = useMemo(() => {
    const upcoming: BookingWithRoom[] = []
    const past: BookingWithRoom[] = []

    bookings.forEach((b) => {
      const isUpcomingStatus = ['pending', 'confirmed', 'checked_in'].includes(b.status)
      const isFutureOrToday = b.check_out >= todayStr

      if (isUpcomingStatus && isFutureOrToday) {
        upcoming.push(b)
      } else {
        past.push(b)
      }
    })

    return { upcomingBookings: upcoming, pastBookings: past }
  }, [bookings, todayStr])

  const displayedList = activeTab === 'upcoming' ? upcomingBookings : pastBookings

  // Cancellation handler
  const handleConfirmCancel = async () => {
    if (!bookingToCancel) return

    setCancelling(true)
    setCancelErrorMessage(null)
    setCancelRawError(null)

    try {
      const { data, error: funcError } = await supabase.functions.invoke('workflow-gateway', {
        body: {
          action: 'booking_action',
          payload: {
            booking_id: bookingToCancel.id,
            action: 'cancel',
          },
        },
      })

      setCancelling(false)

      if (funcError) {
        setCancelErrorMessage(t('myBookings.cancelPendingIntegration'))
        setCancelRawError(funcError.message || String(funcError))
        return
      }

      // Check if function response returned an error payload
      if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
        setCancelErrorMessage(t('myBookings.cancelPendingIntegration'))
        setCancelRawError((data as { error: string }).error)
        return
      }

      // If call succeeded, refresh the list and show new status from DB
      setBookingToCancel(null)
      await refetch()
    } catch (err: unknown) {
      setCancelling(false)
      setCancelErrorMessage(t('myBookings.cancelPendingIntegration'))
      setCancelRawError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-10">
      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-primary">
            {t('myBookings.pageTitle')}
          </h1>
          <p className="text-muted text-sm sm:text-base mt-1">
            {t('myBookings.pageSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => refetch()} loading={loading}>
            🔄 {t('myBookings.refresh')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/book')}>
            ➕ {t('myBookings.startBooking')}
          </Button>
        </div>
      </div>

      {/* Cancellation Error Banner */}
      {cancelErrorMessage && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm">⚠️ {cancelErrorMessage}</span>
            <button
              onClick={() => {
                setCancelErrorMessage(null)
                setCancelRawError(null)
              }}
              className="text-xs text-amber-700 hover:text-amber-950 font-bold"
            >
              ✕
            </button>
          </div>
          {cancelRawError && (
            <p className="text-xs text-amber-700 font-mono break-all pt-1 border-t border-amber-200">
              Technical detail: {cancelRawError}
            </p>
          )}
        </div>
      )}

      {/* ── TABS ── */}
      <div className="flex items-center border-b border-border">
        <button
          type="button"
          onClick={() => setActiveTab('upcoming')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'upcoming'
              ? 'border-secondary text-secondary'
              : 'border-transparent text-muted hover:text-text'
          }`}
        >
          <span>{t('myBookings.tabUpcoming')}</span>
          <span className="px-2 py-0.5 rounded-full text-xs bg-background text-muted">
            {upcomingBookings.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('past')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'past'
              ? 'border-secondary text-secondary'
              : 'border-transparent text-muted hover:text-text'
          }`}
        >
          <span>{t('myBookings.tabPast')}</span>
          <span className="px-2 py-0.5 rounded-full text-xs bg-background text-muted">
            {pastBookings.length}
          </span>
        </button>
      </div>

      {/* ── CONTENT AREA ── */}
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
      ) : displayedList.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-border p-8">
          <EmptyState
            title={
              activeTab === 'upcoming'
                ? t('myBookings.emptyUpcomingTitle')
                : t('myBookings.emptyPastTitle')
            }
            description={
              activeTab === 'upcoming'
                ? t('myBookings.emptyUpcomingDesc')
                : t('myBookings.emptyPastDesc')
            }
            action={
              activeTab === 'upcoming'
                ? {
                    label: t('myBookings.startBooking'),
                    onClick: () => navigate('/book'),
                  }
                : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {displayedList.map((item) => {
            const nights = nightsBetween(item.check_in, item.check_out)
            const roomType = item.room?.room_type || 'Room'
            const roomNumber = item.room?.room_number ? `#${item.room.room_number}` : ''
            const pricePerNight = item.room?.price_per_night || 0
            const estimatedTotal = nights * pricePerNight

            const canCancel = ['pending', 'confirmed'].includes(item.status)

            return (
              <div
                key={item.id}
                className="bg-surface rounded-2xl border border-border shadow-sm p-6 hover:shadow-md transition-shadow flex flex-col md:flex-row md:items-center justify-between gap-6"
              >
                {/* Left: Info */}
                <div className="space-y-3 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-lg font-bold text-primary">
                      {roomType} {roomNumber}
                    </span>
                    <StatusBadge status={item.status} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2 gap-x-6 text-sm">
                    <div>
                      <span className="text-muted block text-xs">{t('myBookings.dates')}</span>
                      <span className="font-medium text-text">
                        {formatDate(item.check_in, activeLang)} – {formatDate(item.check_out, activeLang)}
                      </span>
                    </div>

                    <div>
                      <span className="text-muted block text-xs">{t('myBookings.duration')}</span>
                      <span className="font-medium text-text">
                        {nights} {t('booking.nights', { count: nights })}
                      </span>
                    </div>

                    <div>
                      <span className="text-muted block text-xs">{t('myBookings.price')}</span>
                      <span className="font-bold text-primary text-base">
                        {item.total_price !== null && item.total_price > 0 ? (
                          formatPrice(item.total_price)
                        ) : (
                          <>
                            {formatPrice(estimatedTotal)}{' '}
                            <span className="text-[10px] font-normal text-muted italic">
                              ({t('myBookings.estimated')})
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-3 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedBooking(item)}
                  >
                    {t('myBookings.detailsBtn')}
                  </Button>

                  {canCancel && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger/10"
                      onClick={() => setBookingToCancel(item)}
                    >
                      {t('myBookings.cancelBtn')}
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── DETAIL MODAL ── */}
      {selectedBooking && (
        <Modal
          open={Boolean(selectedBooking)}
          onClose={() => setSelectedBooking(null)}
          title={t('myBookings.detailTitle')}
          size="md"
          footer={
            <Button variant="outline" onClick={() => setSelectedBooking(null)}>
              {t('components.close')}
            </Button>
          }
        >
          <div className="space-y-6">
            {/* Header / Status Banner */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-background border border-border">
              <div>
                <p className="text-xs text-muted">Booking Reference</p>
                <p className="text-xs font-mono font-bold text-text break-all">
                  {selectedBooking.id}
                </p>
              </div>
              <StatusBadge status={selectedBooking.status} />
            </div>

            {/* Room Info */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-primary uppercase tracking-wider">
                {t('myBookings.modalRoomInfo')}
              </h4>
              <div className="grid grid-cols-2 gap-3 text-sm bg-background p-4 rounded-xl border border-border">
                <div>
                  <span className="text-muted text-xs block">{t('myBookings.modalType')}</span>
                  <span className="font-semibold text-text">
                    {selectedBooking.room?.room_type || 'Room'}
                  </span>
                </div>
                <div>
                  <span className="text-muted text-xs block">{t('myBookings.room')}</span>
                  <span className="font-semibold text-text">
                    #{selectedBooking.room?.room_number || 'N/A'}
                  </span>
                </div>
                {selectedBooking.room?.floor !== null && selectedBooking.room?.floor !== undefined && (
                  <div>
                    <span className="text-muted text-xs block">{t('myBookings.modalFloor')}</span>
                    <span className="font-medium text-text">{selectedBooking.room.floor}</span>
                  </div>
                )}
                {selectedBooking.room?.capacity && (
                  <div>
                    <span className="text-muted text-xs block">{t('myBookings.modalCapacity')}</span>
                    <span className="font-medium text-text">
                      {selectedBooking.room.capacity} guests
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Dates & Billing */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-primary uppercase tracking-wider">
                Stay & Pricing
              </h4>
              <div className="space-y-2 text-sm bg-background p-4 rounded-xl border border-border">
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('myBookings.dates')}</span>
                  <span className="font-medium text-text">
                    {formatDate(selectedBooking.check_in, activeLang)} –{' '}
                    {formatDate(selectedBooking.check_out, activeLang)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('myBookings.duration')}</span>
                  <span className="font-medium text-text">
                    {nightsBetween(selectedBooking.check_in, selectedBooking.check_out)}{' '}
                    {t('booking.nights', {
                      count: nightsBetween(selectedBooking.check_in, selectedBooking.check_out),
                    })}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('myBookings.modalBookedOn')}</span>
                  <span className="font-medium text-text">
                    {formatDate(selectedBooking.created_at, activeLang)}
                  </span>
                </div>
                <div className="flex justify-between py-1 pt-2">
                  <span className="font-semibold text-text">{t('myBookings.price')}</span>
                  <span className="font-bold text-primary text-base">
                    {selectedBooking.total_price !== null && selectedBooking.total_price > 0 ? (
                      formatPrice(selectedBooking.total_price)
                    ) : (
                      <>
                        {formatPrice(
                          nightsBetween(selectedBooking.check_in, selectedBooking.check_out) *
                            (selectedBooking.room?.price_per_night || 0)
                        )}{' '}
                        <span className="text-xs font-normal text-muted italic">
                          ({t('myBookings.estimated')})
                        </span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Status explanation helper */}
            <div className="p-3.5 rounded-xl bg-secondary/10 border border-secondary/20 text-xs text-text space-y-1">
              <span className="font-bold text-secondary block">
                ℹ️ {t('myBookings.modalStatusHelp')}
              </span>
              <p className="text-muted leading-relaxed">
                {t(`myBookings.statusHelp.${selectedBooking.status}`, {
                  defaultValue: `Status is currently ${selectedBooking.status}.`,
                })}
              </p>
            </div>
          </div>
        </Modal>
      )}

      {/* ── CANCEL CONFIRM DIALOG ── */}
      {bookingToCancel && (
        <ConfirmDialog
          open={Boolean(bookingToCancel)}
          onClose={() => {
            if (!cancelling) setBookingToCancel(null)
          }}
          onConfirm={handleConfirmCancel}
          title={t('myBookings.confirmCancelTitle')}
          confirmLabel={cancelling ? t('myBookings.cancelling') : t('myBookings.confirmCancelBtn')}
          cancelLabel={t('myBookings.keepBookingBtn')}
          variant="danger"
          description={
            <div className="space-y-3 pt-2 text-start">
              <p className="text-sm text-muted">
                {t('myBookings.confirmCancelDesc')}
              </p>
              <div className="bg-background rounded-lg p-3 text-xs border border-border space-y-1">
                <p>
                  <strong>{bookingToCancel.room?.room_type || 'Room'}</strong>{' '}
                  (#{bookingToCancel.room?.room_number})
                </p>
                <p className="text-muted">
                  {formatDate(bookingToCancel.check_in, activeLang)} –{' '}
                  {formatDate(bookingToCancel.check_out, activeLang)}
                </p>
              </div>
            </div>
          }
        />
      )}
    </div>
  )
}
