# Hotel Management System — Module 1: Guest Portal (Room Booking & AI Concierge)

Guest-facing web portal built with React, Vite, TypeScript, Tailwind CSS v4, i18next (English LTR & Arabic RTL), and Supabase.

## What Module 1 Does

- **Guest Authentication**: Email/password sign-up and sign-in via Supabase Auth, with automatic session persistence and dynamic `profiles` + `guests` lookup.
- **Hotel Showcase**: Public Home page with featured room types (grouped from live `rooms` data), services preview, and a "Your Current Booking" card for signed-in guests.
- **Hotel Services & Policies**: Filterable directory of active `hotel_services` (`service`, `facility`, `policy`) in English and Arabic.
- **Room Booking**: Date-range availability search via the `get_available_rooms` RPC, estimated total calculation, `pending` booking submission, `23P01` overlap protection, and status polling.
- **My Bookings**: Current/upcoming and past reservations list, detailed modal view, and cancellation requests via the `workflow-gateway` Edge Function.
- **AI Concierge**: Bilingual chat UI backed by the `workflow-gateway` Edge Function (`concierge_chat` action) with graceful "not connected" handling.

## Pages

| Route | Access | Description |
|---|---|---|
| `/` | Public | Home page (Hero, current booking card, featured room types, services preview, AI concierge card) |
| `/services` | Public | Hotel Services, Facilities, and Policies with category filter tabs |
| `/login` | Public | Guest sign-in page |
| `/signup` | Public | Guest registration page |
| `/book` | Protected | Room availability search and booking submission |
| `/my-bookings` | Protected | Current/upcoming & past bookings, detail modal, and cancellation |
| `/concierge` | Protected | AI Concierge chat interface |
| `/auth-debug` | Protected | Developer page showing Auth user, `profiles` row, and `guestId` |
| `/connection-test` | Public | Supabase `rooms` table connectivity check |
| `/components-demo` | Public | Visual showcase of shared UI components in EN/AR |

## How to Run Locally

1. Navigate into this folder:
   ```bash
   cd hotel-module1-booking
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase project values (use only the **Publishable / Anon** key, never `service_role`):
   ```bash
   cp .env.example .env
   ```
   Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_M2_URL` (optional)
3. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173` in your browser.

## Test Login Roles

- **`guest` role**: Default role assigned by the database signup trigger. Can search rooms, submit bookings (`/book`), view/cancel reservations (`/my-bookings`), and use the AI Concierge (`/concierge`).
- **`staff` / `admin` roles**: Can sign in, but protected guest pages display a notice (*"This portal is for hotel guests. Staff members should use the staff applications."*) and booking/concierge submission actions are disabled.
