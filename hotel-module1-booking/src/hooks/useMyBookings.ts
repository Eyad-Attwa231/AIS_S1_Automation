import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export interface BookingWithRoom {
  id: string
  room_id: string
  check_in: string
  check_out: string
  total_price: number | null
  status: string
  created_at: string
  room?: {
    room_number: string
    room_type: string
    floor?: number | null
    capacity?: number
    price_per_night?: number
  } | null
}

export function useMyBookings() {
  const { user, guestId, loading: authLoading } = useAuth()
  const [bookings, setBookings] = useState<BookingWithRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchBookings = useCallback(async () => {
    if (!user || !guestId) {
      setBookings([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    // Attempt 1: Nested rooms query
    const { data, error: queryErr } = await supabase
      .from('bookings')
      .select('id, room_id, check_in, check_out, total_price, status, created_at, rooms(room_number, room_type, floor, capacity, price_per_night)')
      .eq('guest_id', guestId)
      .order('check_in', { ascending: false })

    if (queryErr) {
      // Fallback: Fetch bookings without join, then fetch rooms separately
      const { data: bData, error: bErr } = await supabase
        .from('bookings')
        .select('id, room_id, check_in, check_out, total_price, status, created_at')
        .eq('guest_id', guestId)
        .order('check_in', { ascending: false })

      if (bErr) {
        setError(bErr.message)
        setBookings([])
        setLoading(false)
        return
      }

      if (!bData || bData.length === 0) {
        setBookings([])
        setLoading(false)
        return
      }

      // Fetch distinct room IDs
      const roomIds = Array.from(new Set(bData.map((b) => b.room_id).filter(Boolean)))
      let roomsMap: Record<string, {
        room_number: string
        room_type: string
        floor?: number | null
        capacity?: number
        price_per_night?: number
      }> = {}

      if (roomIds.length > 0) {
        const { data: rData, error: rErr } = await supabase
          .from('rooms')
          .select('id, room_number, room_type, floor, capacity, price_per_night')
          .in('id', roomIds)

        if (rErr) {
          setError(`Rooms query failed: ${rErr.message}`)
        } else if (rData) {
          roomsMap = rData.reduce((acc, r) => {
            acc[r.id] = {
              room_number: r.room_number,
              room_type: r.room_type,
              floor: r.floor,
              capacity: r.capacity,
              price_per_night: r.price_per_night,
            }
            return acc
          }, {} as typeof roomsMap)
        }
      }

      const merged: BookingWithRoom[] = bData.map((b) => ({
        id: b.id,
        room_id: b.room_id,
        check_in: b.check_in,
        check_out: b.check_out,
        total_price: b.total_price,
        status: b.status,
        created_at: b.created_at,
        room: roomsMap[b.room_id] ?? null,
      }))

      setBookings(merged)
      setLoading(false)
      return
    }

    if (!data) {
      setBookings([])
      setLoading(false)
      return
    }

    const formatted: BookingWithRoom[] = data.map((item) => {
      const raw = item as unknown as {
        id: string
        room_id: string
        check_in: string
        check_out: string
        total_price: number | null
        status: string
        created_at: string
        rooms?: {
          room_number: string
          room_type: string
          floor?: number | null
          capacity?: number
          price_per_night?: number
        } | {
          room_number: string
          room_type: string
          floor?: number | null
          capacity?: number
          price_per_night?: number
        }[] | null
      }

      const roomObj = Array.isArray(raw.rooms) ? raw.rooms[0] : raw.rooms

      return {
        id: raw.id,
        room_id: raw.room_id,
        check_in: raw.check_in,
        check_out: raw.check_out,
        total_price: raw.total_price,
        status: raw.status,
        created_at: raw.created_at,
        room: roomObj ?? null,
      }
    })

    setBookings(formatted)
    setLoading(false)
  }, [user, guestId])

  useEffect(() => {
    if (!authLoading) {
      fetchBookings()
    }
  }, [authLoading, fetchBookings])

  return { bookings, loading: loading || authLoading, error, refetch: fetchBookings }
}
