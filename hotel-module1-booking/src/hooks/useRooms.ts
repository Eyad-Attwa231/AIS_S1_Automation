import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export interface Room {
  id: string
  room_number: string
  room_type: string
  floor: number | null
  capacity: number
  price_per_night: number
  status: string
}

export interface RoomTypeGroup {
  room_type: string
  count: number
  maxCapacity: number
  minPrice: number
}

export function useRooms() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchRooms = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: err } = await supabase
      .from('rooms')
      .select('id, room_number, room_type, floor, capacity, price_per_night, status')

    if (err) {
      setError(err.message)
      setRooms([])
    } else {
      setRooms((data as Room[]) ?? [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchRooms()
  }, [fetchRooms])

  // Group rooms by room_type
  const roomTypes: RoomTypeGroup[] = Object.values(
    rooms.reduce((acc, room) => {
      const type = room.room_type || 'Standard'
      if (!acc[type]) {
        acc[type] = {
          room_type: type,
          count: 0,
          maxCapacity: room.capacity || 1,
          minPrice: room.price_per_night || 0,
        }
      }
      acc[type].count += 1
      if ((room.capacity || 0) > acc[type].maxCapacity) {
        acc[type].maxCapacity = room.capacity
      }
      if (room.price_per_night && room.price_per_night < acc[type].minPrice) {
        acc[type].minPrice = room.price_per_night
      }
      return acc
    }, {} as Record<string, RoomTypeGroup>)
  )

  return { rooms, roomTypes, loading, error, refetch: fetchRooms }
}
