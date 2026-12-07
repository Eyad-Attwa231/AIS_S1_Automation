import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

// Type for a row coming back from the "rooms" table
interface Room {
  id: string
  room_number: string
  room_type: string
  price_per_night: number
  status: string
}

function ConnectionTest() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // Check whether the required env variables are filled in
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const envMissing = !url || !key

  useEffect(() => {
    // If env variables are empty, don't even try to connect
    if (envMissing) {
      setLoading(false)
      return
    }

    const fetchRooms = async () => {
      const { data, error: queryError } = await supabase
        .from('rooms')
        .select('id, room_number, room_type, price_per_night, status')
        .limit(5)

      if (queryError) {
        setError(queryError.message)
      } else {
        setRooms(data as Room[])
      }
      setLoading(false)
    }

    fetchRooms()
  }, [envMissing])

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="bg-white shadow-lg rounded-2xl p-8 max-w-2xl w-full">
        <h1 className="text-2xl font-bold text-gray-800 mb-4">
          🏨 Hotel Guest Portal — Connection Test
        </h1>

        {/* ---------- Loading ---------- */}
        {loading && (
          <p className="text-gray-500">Connecting to Supabase…</p>
        )}

        {/* ---------- Env vars missing ---------- */}
        {!loading && envMissing && (
          <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-4">
            <p className="font-semibold text-yellow-800">
              ⚠️ Environment variables are not set
            </p>
            <p className="text-yellow-700 mt-1 text-sm">
              Open the <code className="bg-yellow-100 px-1 rounded">.env</code>{' '}
              file in the project root and fill in{' '}
              <code className="bg-yellow-100 px-1 rounded">VITE_SUPABASE_URL</code> and{' '}
              <code className="bg-yellow-100 px-1 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code>,
              then restart the dev server.
            </p>
          </div>
        )}

        {/* ---------- Error ---------- */}
        {!loading && !envMissing && error && (
          <div className="bg-red-50 border border-red-300 rounded-lg p-4">
            <p className="font-semibold text-red-800">❌ Connection error</p>
            <p className="text-red-700 mt-1 text-sm font-mono">{error}</p>
          </div>
        )}

        {/* ---------- Success ---------- */}
        {!loading && !envMissing && !error && (
          <div>
            <div className="bg-green-50 border border-green-300 rounded-lg p-4 mb-6">
              <p className="font-semibold text-green-800">
                ✅ Connected — fetched {rooms.length} row(s)
              </p>
            </div>

            {rooms.length === 0 ? (
              <p className="text-gray-500 text-sm">
                The <code>rooms</code> table is empty or returned no rows.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border border-gray-200 rounded-lg">
                  <thead className="bg-gray-100 text-gray-600 uppercase text-xs">
                    <tr>
                      <th className="px-4 py-2">Room #</th>
                      <th className="px-4 py-2">Type</th>
                      <th className="px-4 py-2">Price / Night</th>
                      <th className="px-4 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((room) => (
                      <tr key={room.id} className="border-t border-gray-100">
                        <td className="px-4 py-2 font-medium">{room.room_number}</td>
                        <td className="px-4 py-2">{room.room_type}</td>
                        <td className="px-4 py-2">${room.price_per_night}</td>
                        <td className="px-4 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              room.status === 'available'
                                ? 'bg-green-100 text-green-700'
                                : room.status === 'occupied'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            {room.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default ConnectionTest
