# Deployment Notes — Module 1 (Guest Portal)

This frontend (`hotel-module1-booking/`) is a static Vite + React SPA that connects to an existing Supabase backend and Edge Function gateway.

## 1. Frontend Environment Variables

Configure these in `.env` (or your hosting provider's build-time environment variables):

- `VITE_SUPABASE_URL`: Your Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: Your Supabase Publishable (anon) key. Never use `service_role` in the frontend.
- `VITE_M2_URL`: Optional URL for Module 2 integration.

## 2. Supabase Database Requirements

The frontend is read-only for catalog tables and only inserts `pending` rows into `bookings`. The following database objects must be live:

- **Tables & RLS**: `rooms`, `hotel_services`, `profiles`, `guests`, `bookings` with appropriate Row Level Security policies so guests can read `rooms` & active `hotel_services`, read their own `profiles`/`guests`/`bookings`, and insert into `bookings` for their own `guest_id`.
- **Auth Signup Trigger**: A Postgres trigger on `auth.users` that automatically creates matching rows in `profiles` (with `role = 'guest'`) and `guests` (`profile_id = user.id`).
- **Availability RPC**: `get_available_rooms(p_check_in, p_check_out, p_room_type)` returning available rooms for the requested date range.
- **Booking Overlap Constraint**: A Postgres exclusion constraint (error code `23P01`) on `bookings` preventing double-booking the same `room_id` for overlapping `[check_in, check_out)` dates.
- **Automated Confirmation**: Backend automation (trigger/webhook/workflow) that confirms `pending` bookings and populates `total_price`.

## 3. Supabase Edge Function (`workflow-gateway`)

Two features invoke the `workflow-gateway` Edge Function via `supabase.functions.invoke('workflow-gateway', ...)`:

1. **Booking Cancellation** (`/my-bookings`):
   - Payload: `{ action: 'booking_action', payload: { booking_id, action: 'cancel' } }`
2. **AI Concierge Chat** (`/concierge`):
   - Payload: `{ action: 'concierge_chat', payload: { message, language } }`
   - Expected response: `{ reply: string }`
   - Grounding requirement: The backend AI workflow must answer strictly from `hotel_services` data (services, facilities, hours, policies) and instruct guests to contact reception when information is unavailable.

**Server-side secrets**: Any LLM API keys, AI model configuration, n8n webhook URLs, and `service_role` credentials must be stored exclusively in Supabase Edge Function secrets / n8n — never in this frontend repository.
