import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export interface HotelService {
  id: string
  category: 'service' | 'facility' | 'policy' | string
  name_en: string
  name_ar: string | null
  description_en: string | null
  description_ar: string | null
  hours: string | null
  is_active: boolean
  sort_order: number | null
}

export function useHotelServices() {
  const [services, setServices] = useState<HotelService[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchServices = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: err } = await supabase
      .from('hotel_services')
      .select('id, category, name_en, name_ar, description_en, description_ar, hours, is_active, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })

    if (err) {
      setError(err.message)
      setServices([])
    } else {
      setServices((data as HotelService[]) ?? [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchServices()
  }, [fetchServices])

  return { services, loading, error, refetch: fetchServices }
}
