import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export interface CurrentBooking {
  id: string
  room_id: string
  check_in: string
  check_out: string
  total_price: number | null
  status: string
  room?: {
    room_number: string
    room_type: string
  } | null
}

export function useCurrentBooking() {
  const { user, guestId, loading: authLoading } = useAuth()
  const [booking, setBooking] = useState<CurrentBooking | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchCurrentBooking = useCallback(async () => {
    if (!user || !guestId) {
      setBooking(null)
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setError(null)

    const today = new Date().toISOString().split('T')[0]

    // Attempt 1: Fetch with nested rooms(...) join
    const { data, error: queryError } = await supabase
      .from('bookings')
      .select('id, room_id, check_in, check_out, total_price, status, rooms(room_number, room_type)')
      .eq('guest_id', guestId)
      .in('status', ['pending', 'confirmed', 'checked_in'])
      .gte('check_out', today)
      .order('check_in', { ascending: true })
      .limit(1)

    if (queryError) {
      // If nested join failed or was blocked, attempt query without join and fetch room separately
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('bookings')
        .select('id, room_id, check_in, check_out, total_price, status')
        .eq('guest_id', guestId)
        .in('status', ['pending', 'confirmed', 'checked_in'])
        .gte('check_out', today)
        .order('check_in', { ascending: true })
        .limit(1)

      if (fallbackError) {
        setError(fallbackError.message)
        setBooking(null)
        setLoading(false)
        return
      }

      if (!fallbackData || fallbackData.length === 0) {
        setBooking(null)
        setLoading(false)
        return
      }

      const raw = fallbackData[0]
      let roomInfo: { room_number: string; room_type: string } | null = null

      if (raw.room_id) {
        const { data: roomData, error: roomError } = await supabase
          .from('rooms')
          .select('room_number, room_type')
          .eq('id', raw.room_id)
          .single()

        if (roomError) {
          setError(`Room query error: ${roomError.message}`)
        } else if (roomData) {
          roomInfo = roomData as { room_number: string; room_type: string }
        }
      }

      setBooking({
        id: raw.id,
        room_id: raw.room_id,
        check_in: raw.check_in,
        check_out: raw.check_out,
        total_price: raw.total_price,
        status: raw.status,
        room: roomInfo,
      })
      setLoading(false)
      return
    }

    if (!data || data.length === 0) {
      setBooking(null)
      setLoading(false)
      return
    }

    const row = data[0] as unknown as {
      id: string
      room_id: string
      check_in: string
      check_out: string
      total_price: number | null
      status: string
      rooms?: { room_number: string; room_type: string } | { room_number: string; room_type: string }[] | null
    }

    const roomObj = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms

    setBooking({
      id: row.id,
      room_id: row.room_id,
      check_in: row.check_in,
      check_out: row.check_out,
      total_price: row.total_price,
      status: row.status,
      room: roomObj ?? null,
    })
    setLoading(false)
  }, [user, guestId])

  useEffect(() => {
    if (!authLoading) {
      fetchCurrentBooking()
    }
  }, [authLoading, fetchCurrentBooking])

  return { booking, loading: loading || authLoading, error, refetch: fetchCurrentBooking }
}
