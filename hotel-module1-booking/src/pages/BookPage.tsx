import { useState, useEffect, useRef, useCallback, type FormEvent } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useRooms } from '../hooks/useRooms'
import { Button } from '../components/shared/Button'
import { StatusBadge } from '../components/shared/StatusBadge'
import { LoadingState } from '../components/shared/LoadingState'
import { ErrorState } from '../components/shared/ErrorState'
import { EmptyState } from '../components/shared/EmptyState'
import { ConfirmDialog } from '../components/shared/ConfirmDialog'
import { StaffNotice } from '../components/auth/StaffNotice'
import { formatPrice, formatDate, nightsBetween } from '../lib/format'

export interface AvailableRoom {
  id: string
  room_number: string
  room_type: string
  floor?: number | null
  capacity: number
  price_per_night: number
  status?: string
}

interface SubmittedBooking {
  id: string
  room_number: string
  room_type: string
  check_in: string
  check_out: string
  nights: number
  estimated_price: number
  status: string
  total_price: number | null
}

export function BookPage() {
  const { t, i18n } = useTranslation()
  const { profile, guestId } = useAuth()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const { roomTypes } = useRooms()

  // Dates default: tomorrow and 2 days from tomorrow
  const todayStr = new Date().toISOString().split('T')[0]
  const defaultCheckIn = new Date()
  defaultCheckIn.setDate(defaultCheckIn.getDate() + 1)
  const defaultCheckInStr = defaultCheckIn.toISOString().split('T')[0]

  const defaultCheckOut = new Date()
  defaultCheckOut.setDate(defaultCheckOut.getDate() + 3)
  const defaultCheckOutStr = defaultCheckOut.toISOString().split('T')[0]

  const [checkIn, setCheckIn] = useState(defaultCheckInStr)
  const [checkOut, setCheckOut] = useState(defaultCheckOutStr)
  const [selectedType, setSelectedType] = useState<string>('')

  // Preselect room type if present in URL
  useEffect(() => {
    const typeFromUrl = searchParams.get('type')
    if (typeFromUrl) {
      setSelectedType(typeFromUrl)
    }
  }, [searchParams])

  const [validationError, setValidationError] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [availableRooms, setAvailableRooms] = useState<AvailableRoom[]>([])

  // Modal confirm selection
  const [roomToBook, setRoomToBook] = useState<AvailableRoom | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [bookingSubmitError, setBookingSubmitError] = useState<string | null>(null)

  // Success panel & polling
  const [confirmedBooking, setConfirmedBooking] = useState<SubmittedBooking | null>(null)
  const [pollingFinished, setPollingFinished] = useState(false)
  const pollTimerRef = useRef<number | null>(null)
  const pollCountRef = useRef(0)

  const activeLang = i18n.language
  const isGuest = profile?.role === 'guest'

  // Clean up polling timer on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current)
      }
    }
  }, [])

  const executeSearch = useCallback(
    async (inDate: string, outDate: string, typeFilter: string) => {
      setValidationError(null)
      setSearchError(null)

      if (!inDate || !outDate) {
        setValidationError(t('booking.errDatesRequired'))
        return
      }

      if (inDate < todayStr) {
        setValidationError(t('booking.errPastCheckIn'))
        return
      }

      if (outDate <= inDate) {
        setValidationError(t('booking.errCheckOutAfter'))
        return
      }

      setSearching(true)
      setHasSearched(true)

      const p_room_type = typeFilter && typeFilter !== 'ALL' ? typeFilter : null

      const { data, error } = await supabase.rpc('get_available_rooms', {
        p_check_in: inDate,
        p_check_out: outDate,
        p_room_type,
      })

      setSearching(false)

      if (error) {
        setSearchError(error.message)
        setAvailableRooms([])
      } else {
        setAvailableRooms((data as AvailableRoom[]) ?? [])
      }
    },
    [t, todayStr]
  )

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    executeSearch(checkIn, checkOut, selectedType)
  }

  // Handle booking submission
  const handleConfirmBooking = async () => {
    if (!roomToBook) return
    setBookingSubmitError(null)

    if (!isGuest) {
      setBookingSubmitError(t('booking.staffNoticeBooking'))
      return
    }

    if (!guestId) {
      setBookingSubmitError(t('booking.guestIdMissing'))
      return
    }

    setSubmitting(true)

    // Strictly send ONLY these 5 fields. Do NOT send total_price.
    const { data, error } = await supabase
      .from('bookings')
      .insert({
        guest_id: guestId,
        room_id: roomToBook.id,
        check_in: checkIn,
        check_out: checkOut,
        status: 'pending',
      })
      .select()
      .single()

    setSubmitting(false)

    if (error) {
      // Postgres exclusion violation (overlap) code 23P01
      if (error.code === '23P01' || error.message.includes('23P01') || error.message.toLowerCase().includes('overlap')) {
        setBookingSubmitError(t('booking.overlapError'))
        // Re-run search to refresh results
        executeSearch(checkIn, checkOut, selectedType)
      } else {
        setBookingSubmitError(error.message)
      }
      return
    }

    // Success: prepare submitted booking state and start status follow-up polling
    const nights = nightsBetween(checkIn, checkOut)
    const estimatedTotal = nights * roomToBook.price_per_night

    const newBooking: SubmittedBooking = {
      id: data.id,
      room_number: roomToBook.room_number,
      room_type: roomToBook.room_type,
      check_in: checkIn,
      check_out: checkOut,
      nights,
      estimated_price: estimatedTotal,
      status: data.status || 'pending',
      total_price: data.total_price ?? null,
    }

    setConfirmedBooking(newBooking)
    setRoomToBook(null)
    setPollingFinished(false)

    // Start polling every 5 seconds for up to 2 minutes (24 polls * 5s = 120s)
    pollCountRef.current = 0
    if (pollTimerRef.current) clearInterval(pollTimerRef.current)

    pollTimerRef.current = window.setInterval(async () => {
      pollCountRef.current += 1
      if (pollCountRef.current > 24) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current)
        setPollingFinished(true)
        return
      }

      const { data: updatedBooking, error: pollErr } = await supabase
        .from('bookings')
        .select('id, status, total_price')
        .eq('id', newBooking.id)
        .single()

      if (!pollErr && updatedBooking) {
        setConfirmedBooking((prev) => {
          if (!prev) return null
          return {
            ...prev,
            status: updatedBooking.status,
            total_price: updatedBooking.total_price,
          }
        })

        // If status changed from pending, we can stop polling early
        if (updatedBooking.status !== 'pending') {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current)
          setPollingFinished(true)
        }
      }
    }, 5000)
  }

  const nights = nightsBetween(checkIn, checkOut)

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-12">
      {/* Staff notice if not a guest */}
      <StaffNotice />

      {/* ── HEADER ── */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <h1 className="text-3xl sm:text-4xl font-bold text-primary">
          {t('booking.pageTitle')}
        </h1>
        <p className="text-muted text-sm sm:text-base">
          {t('booking.pageSubtitle')}
        </p>
      </div>

      {/* ── SUCCESS PANEL (When booking was just submitted) ── */}
      {confirmedBooking ? (
        <div className="max-w-2xl mx-auto bg-surface rounded-2xl border border-green-200 shadow-lg p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-3xl mx-auto mb-2">
              ✓
            </div>
            <h2 className="text-2xl font-bold text-primary">
              {t('booking.successTitle')}
            </h2>
            <p className="text-muted text-sm">
              {t('booking.successMessage')}
            </p>
          </div>

          <div className="bg-background rounded-xl p-5 border border-border space-y-3 text-sm">
            <div className="flex justify-between items-center py-1 border-b border-border">
              <span className="text-muted">{t('booking.statusLabel')}</span>
              <StatusBadge status={confirmedBooking.status} />
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border">
              <span className="text-muted">{t('booking.roomLabel')}</span>
              <span className="font-semibold text-text">
                {confirmedBooking.room_type} (#{confirmedBooking.room_number})
              </span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border">
              <span className="text-muted">{t('booking.datesLabel')}</span>
              <span className="font-medium text-text">
                {formatDate(confirmedBooking.check_in, activeLang)} –{' '}
                {formatDate(confirmedBooking.check_out, activeLang)}
              </span>
            </div>
            <div className="flex justify-between items-center py-1 border-b border-border">
              <span className="text-muted">{t('booking.modalNights')}</span>
              <span className="font-medium text-text">
                {confirmedBooking.nights}{' '}
                {t('booking.nights', { count: confirmedBooking.nights })}
              </span>
            </div>
            <div className="flex justify-between items-center py-1">
              <span className="text-muted">{t('booking.estimatedTotal')}</span>
              <span className="font-bold text-primary text-base">
                {confirmedBooking.total_price !== null && confirmedBooking.total_price > 0
                  ? formatPrice(confirmedBooking.total_price)
                  : `${formatPrice(confirmedBooking.estimated_price)} (${t('booking.estimatedBadge')})`}
              </span>
            </div>
          </div>

          {/* Follow-up Note */}
          <div className="text-center">
            {confirmedBooking.status === 'pending' && !pollingFinished ? (
              <p className="text-xs text-muted flex items-center justify-center gap-2">
                <span className="animate-spin text-secondary">⏳</span>
                <span>Checking status update…</span>
              </p>
            ) : confirmedBooking.status === 'pending' && pollingFinished ? (
              <p className="text-xs text-muted font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-lg p-2.5">
                {t('booking.stillPending')}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              variant="primary"
              fullWidth
              onClick={() => navigate('/my-bookings')}
            >
              {t('booking.viewMyBookings')} →
            </Button>
            <Button
              variant="outline"
              fullWidth
              onClick={() => {
                setConfirmedBooking(null)
                setHasSearched(false)
                setAvailableRooms([])
              }}
            >
              {t('booking.bookAnother')}
            </Button>
          </div>
        </div>
      ) : (
        /* ── SEARCH & RESULTS SECTION ── */
        <div className="space-y-12">
          {/* Search Form Card */}
          <div className="bg-surface rounded-2xl border border-border shadow-sm p-6 sm:p-8 max-w-4xl mx-auto">
            <form onSubmit={handleSearchSubmit} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {/* Check In */}
                <div className="space-y-1.5">
                  <label htmlFor="check_in" className="text-sm font-semibold text-text">
                    {t('booking.checkIn')}
                  </label>
                  <input
                    id="check_in"
                    type="date"
                    min={todayStr}
                    value={checkIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    required
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-secondary focus:border-secondary transition-colors"
                  />
                </div>

                {/* Check Out */}
                <div className="space-y-1.5">
                  <label htmlFor="check_out" className="text-sm font-semibold text-text">
                    {t('booking.checkOut')}
                  </label>
                  <input
                    id="check_out"
                    type="date"
                    min={checkIn || todayStr}
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    required
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-secondary focus:border-secondary transition-colors"
                  />
                </div>

                {/* Room Type Filter */}
                <div className="space-y-1.5">
                  <label htmlFor="room_type" className="text-sm font-semibold text-text">
                    {t('booking.roomType')}
                  </label>
                  <select
                    id="room_type"
                    value={selectedType}
                    onChange={(e) => setSelectedType(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-secondary focus:border-secondary transition-colors"
                  >
                    <option value="">{t('booking.allTypes')}</option>
                    {roomTypes.map((rt) => (
                      <option key={rt.room_type} value={rt.room_type}>
                        {rt.room_type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {validationError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {validationError}
                </div>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  loading={searching}
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  {searching ? t('booking.searching') : t('booking.searchButton')}
                </Button>
              </div>
            </form>
          </div>

          {/* Search Results Area */}
          <div className="space-y-6">
            {searching ? (
              <div className="py-16 bg-surface rounded-2xl border border-border">
                <LoadingState message={t('booking.searching')} />
              </div>
            ) : searchError ? (
              <div className="py-12 bg-surface rounded-2xl border border-border">
                <ErrorState
                  title={t('components.error')}
                  description={searchError}
                  onRetry={() => executeSearch(checkIn, checkOut, selectedType)}
                />
              </div>
            ) : hasSearched && availableRooms.length === 0 ? (
              <div className="bg-surface rounded-2xl border border-border">
                <EmptyState
                  title={t('booking.noRoomsTitle')}
                  description={t('booking.noRoomsDesc')}
                />
              </div>
            ) : hasSearched && availableRooms.length > 0 ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl sm:text-2xl font-bold text-primary">
                    {t('booking.resultsTitle')} ({availableRooms.length})
                  </h2>
                  <p className="text-xs text-muted">
                    {formatDate(checkIn, activeLang)} – {formatDate(checkOut, activeLang)} ({nights}{' '}
                    {t('booking.nights', { count: nights })})
                  </p>
                </div>

                {bookingSubmitError && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-300 text-sm text-red-800">
                    <p className="font-semibold">{bookingSubmitError}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {availableRooms.map((room) => {
                    const estimatedTotal = nights * room.price_per_night

                    return (
                      <div
                        key={room.id}
                        className="bg-surface rounded-2xl border border-border shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow"
                      >
                        {/* Header Gradient */}
                        <div className="h-36 bg-gradient-to-tr from-primary via-[#214368] to-secondary p-5 text-white flex flex-col justify-between">
                          <div className="flex justify-between items-start">
                            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-sm">
                              {t('booking.capacity', { count: room.capacity })}
                            </span>
                            {room.floor !== null && room.floor !== undefined && (
                              <span className="text-xs font-medium text-white/80">
                                {t('booking.floor', { floor: room.floor })}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-xs text-white/70 uppercase tracking-wider">
                              Room #{room.room_number}
                            </span>
                            <h3 className="text-xl font-bold text-white tracking-tight">
                              {room.room_type}
                            </h3>
                          </div>
                        </div>

                        {/* Details & Pricing */}
                        <div className="p-6 space-y-6 flex-1 flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex justify-between items-baseline">
                              <span className="text-xs text-muted">Rate</span>
                              <span className="text-base font-bold text-text">
                                {formatPrice(room.price_per_night)}
                                <span className="text-xs font-normal text-muted ms-1">
                                  {t('booking.perNight')}
                                </span>
                              </span>
                            </div>

                            <div className="flex justify-between items-baseline pt-2 border-t border-border">
                              <div>
                                <span className="text-xs font-semibold text-primary block">
                                  {t('booking.estimatedTotal')}
                                </span>
                                <span className="text-[10px] text-muted italic">
                                  ({nights} {t('booking.nights', { count: nights })})
                                </span>
                              </div>
                              <div className="text-end">
                                <span className="text-xl font-bold text-primary">
                                  {formatPrice(estimatedTotal)}
                                </span>
                                <span className="ms-1 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-secondary/10 text-secondary">
                                  {t('booking.estimatedBadge')}
                                </span>
                              </div>
                            </div>
                          </div>

                          {isGuest ? (
                            <Button
                              variant="primary"
                              fullWidth
                              onClick={() => {
                                setBookingSubmitError(null)
                                setRoomToBook(room)
                              }}
                            >
                              {t('booking.bookRoomButton')}
                            </Button>
                          ) : (
                            <div className="text-center p-2 rounded-lg bg-background text-xs text-muted">
                              {t('booking.staffNoticeBooking')}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ── CONFIRM BOOKING MODAL DIALOG ── */}
      {roomToBook && (
        <ConfirmDialog
          open={Boolean(roomToBook)}
          onClose={() => {
            if (!submitting) setRoomToBook(null)
          }}
          onConfirm={handleConfirmBooking}
          title={t('booking.modalTitle')}
          confirmLabel={submitting ? t('booking.submitting') : t('booking.modalConfirmBtn')}
          cancelLabel={t('components.cancel')}
          variant="primary"
          description={
            <div className="space-y-4 pt-2 text-start">
              <div className="bg-background rounded-xl p-4 border border-border space-y-2.5 text-sm">
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('booking.modalRoom')}</span>
                  <span className="font-semibold text-text">
                    {roomToBook.room_type} (#{roomToBook.room_number})
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('booking.modalDates')}</span>
                  <span className="font-medium text-text">
                    {formatDate(checkIn, activeLang)} – {formatDate(checkOut, activeLang)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border">
                  <span className="text-muted">{t('booking.modalNights')}</span>
                  <span className="font-medium text-text">
                    {nights} {t('booking.nights', { count: nights })}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <div>
                    <span className="text-muted block">{t('booking.modalEstimated')}</span>
                    <span className="text-[10px] text-muted">
                      ({formatPrice(roomToBook.price_per_night)} x {nights})
                    </span>
                  </div>
                  <span className="font-bold text-primary text-lg">
                    {formatPrice(nights * roomToBook.price_per_night)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-muted leading-relaxed">
                ℹ️ {t('booking.modalDisclaimer')}
              </p>
            </div>
          }
        />
      )}
    </div>
  )
}
