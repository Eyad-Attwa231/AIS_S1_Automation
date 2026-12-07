# Module 4 (`hotel-module4-rooms`) — Deployment Notes

This document summarizes the runtime requirements, live Supabase dependencies, write boundaries, and pending integrations for **HMS Module 4 — Room & Shift Operations**.

---

## 1. Environment Variables (Client-Side Only)

Copy `.env.example` to `.env` inside `hotel-module4-rooms/` and set:

- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable (anon) key

> **Security Rule:** Never expose or configure `service_role` or any private/secret key in client-side code or `.env` files shipped with the frontend.

---

## 2. Live Supabase Dependencies

The frontend is ready to run directly against the shared Supabase backend using the following read/write contract:

### Authentication & Access Control
- **Supabase Auth**: `signInWithPassword({ email, password })` and `signOut()`.
- **`public.profiles`** *(read-only)*: Queries `id, full_name, role` where `id = auth.uid()`. Only accounts with `role` equal to `employee` or `admin` are permitted; all other accounts are signed out and blocked by `RouteGuard`.

### Read-Only Queries & RPCs
- **`public.rooms`** *(read)*: Selects `id, room_number, room_type, floor, capacity, price_per_night, status, created_at` ordered by `room_number`.
- **`public.get_front_desk_bookings(p_from, p_to)`** *(read-only RPC)*: Returns `booking_id, room_id, room_number, guest_name, check_in, check_out, status` for the selected `YYYY-MM-DD` range (defaults to `-7` days to `+14` days from today). Used instead of direct `bookings` table queries due to RLS restrictions for `employee` accounts.
- **`public.shifts`** *(read-only)*: Selects `id, start_time, end_time, notes, created_at` joined with `employees(job_title, profiles(full_name), departments(name))`, formatted in `Africa/Cairo` time and grouped into Morning / Evening / Night shifts.

### Single Permitted Write
- **`public.rooms.status`** *(update only)*: Handled exclusively by `updateRoomStatus` in `src/context/AppContext.tsx`:
  ```ts
  supabase.from('rooms').update({ status: newStatus }).eq('id', roomId).select()
  ```
  - **Housekeeping**: `Start Cleaning` (`dirty` → `cleaning`) and `Mark Ready` (`cleaning` → `ready`).
  - **Room Status Management**: `Apply Status Change` with `ConfirmDialog` for `available`, `dirty`, `cleaning`, `ready`, or `maintenance` (`occupied` is excluded).
  - Enforces a 1-row response check to detect RLS rejections (`"Not allowed or room not found"`) and re-fetches `rooms` on success.

---

## 3. Pending Integrations & Local-Only Features

- **Front Desk Check-in / Check-out**: Buttons remain disabled with a `"Pending integration"` banner until the `workflow-gateway` service/actions for booking lifecycle transitions are deployed.
- **Maintenance Issue Logging**: Issue creation button remains disabled with `"Pending integration"` until a dedicated maintenance work-orders table schema is agreed upon and deployed.
- **Shift Handover Notes**: Form remains strictly a local browser draft stored in `localStorage` (`hms_handover_draft`) and is never written to Supabase.

---

## 4. Build & Run Verification

Run from inside `hotel-module4-rooms/`:

```bash
npm ci
npm run build
npm run dev
```
