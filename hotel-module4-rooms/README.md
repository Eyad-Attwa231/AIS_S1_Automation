# HMS Module 4 — Room & Shift Operations

**HMS Module 4** is a React, Vite, and TypeScript operations portal for hotel staff and administrators. It manages live room readiness, room status transitions, housekeeping turnover workflows, maintenance visibility, front desk booking schedules, and shift schedules with bilingual English (LTR) and Arabic (RTL) support.

---

## What Module 4 Does

- **Live Supabase Integration**: Connects directly to Supabase using the client-side publishable/anon key (never `service_role`).
- **Role-Gated Staff Portal**: Authenticates users via Supabase Auth (`email` + `password`) and verifies their role in the `profiles` table (`employee` or `admin` only).
- **Room Operations & Readiness**: Tracks live room statuses (`available`, `occupied`, `dirty`, `cleaning`, `ready`, `maintenance`) across the dashboard, sidebar counters, and operational workflows.
- **Controlled Room Status Writes**: Allows authorized staff to update `rooms.status` from Housekeeping and Room Status Management, while keeping all other tables strictly read-only.
- **Bilingual RTL/LTR Interface**: Supports instant switching between English (`Inter`, LTR) and Arabic (`Cairo`, RTL) using CSS logical properties and Cairo timezone (`Africa/Cairo`) formatting for shift schedules.

---

## The 6 Pages

1. **Rooms Dashboard** (`src/pages/RoomsDashboard.tsx`)
   - Displays stat cards per lowercase room status (`available`, `occupied`, `dirty`, `cleaning`, `ready`, `maintenance`) and occupancy rate.
   - Lists all rooms from the Supabase `rooms` table (`id`, `room_number`, `room_type`, `floor`, `capacity`, `price_per_night`, `status`, `created_at`) with search, status/floor filtering, pagination, and a read-only inspection modal.

2. **Room Status Management** (`src/pages/RoomStatusMgmt.tsx`)
   - Allows selecting a room from the live `rooms` table and changing its status to `available`, `dirty`, `cleaning`, `ready`, or `maintenance` (excluding `occupied`, which is reserved for check-in).
   - Uses a `ConfirmDialog` before writing to `rooms.status` and re-fetches rooms from Supabase upon success.

3. **Housekeeping** (`src/pages/Housekeeping.tsx`)
   - Displays rooms in `dirty`, `cleaning`, and `ready` states with filter tabs and status counts.
   - Provides **Start Cleaning** (`dirty` → `cleaning`) and **Mark Ready** (`cleaning` → `ready`) actions that update `rooms.status` and refresh live data.

4. **Maintenance** (`src/pages/Maintenance.tsx`)
   - Lists rooms currently in `maintenance` status from the `rooms` table alongside an operational readiness card (`ready` + `available` / total).
   - Issue logging remains disabled (`Pending integration`).

5. **Front Desk** (`src/pages/FrontDesk.tsx`)
   - Queries the `get_front_desk_bookings` RPC with `From` and `To` date inputs (defaulting from 7 days before today to 14 days after today).
   - Displays `booking_id`, `room_number`, `guest_name`, `check_in`, `check_out`, and raw lowercase `status`, plus 4 stat cards computed from the RPC result and `rooms`.
   - **Check-in** and **Check-out** buttons remain disabled under a single **Pending integration** banner.

6. **Shifts & Handover** (`src/pages/Shifts.tsx`)
   - Reads live records from `shifts` joined with `employees` (`job_title`), `profiles` (`full_name`), and `departments` (`name`).
   - Converts `start_time` and `end_time` to `Africa/Cairo` time and groups shifts into **Morning**, **Evening**, and **Night** rotations by start hour.
   - Includes a **Shift Handover Notes** form that stays strictly as a local browser draft (`localStorage`) and is **not saved to the database**.

---

## How to Run

### Prerequisites
- Node.js (v18+ recommended) and `npm`
- Access to a configured Supabase project

### Setup & Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and fill in your Supabase project URL and **publishable (anon) key** (never use a `service_role` or secret key):
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-publishable-anon-key
   ```

3. **Run the development server**
   ```bash
   npm run dev
   ```

4. **Build for production** (optional)
   ```bash
   npm run build
   ```

---

## Authentication & Test Login Roles (`employee` / `admin` Only)

- **Login Method**: Real Supabase Auth (`supabase.auth.signInWithPassword`) using email and password on the Login page (`src/pages/LoginPage.tsx`).
- **Role Verification**: After sign-in, `AuthContext` (`src/context/AuthContext.tsx`) queries the `profiles` table for the authenticated user's row (`id = auth user id`) to read `full_name` and `role`.
- **Allowed Roles**: Access is granted **only** when `role` is `employee` or `admin`.
- **Restricted Accounts**: Any other role (such as `guest`) or any account without a matching `profiles` record is immediately signed out via `supabase.auth.signOut()` and blocked by `RouteGuard` with an access-denied message.

---

## Read-Only vs. The Only Write (`rooms.status`)

This application operates almost entirely in **read-only mode**, with **one single database write** permitted:

### Read-Only Operations
- **`profiles`**: Read on login/session initialization (`id`, `full_name`, `role`).
- **`rooms`**: Read across Dashboard, Room Status Management, Housekeeping, Maintenance, Front Desk readiness card, and Sidebar counters (`id`, `room_number`, `room_type`, `floor`, `capacity`, `price_per_night`, `status`, `created_at`).
- **`get_front_desk_bookings` RPC**: Read-only RPC returning `booking_id`, `room_id`, `room_number`, `guest_name`, `check_in`, `check_out`, and `status`.
- **`shifts` (with `employees`, `profiles`, `departments`)**: Read-only shift schedule and staff roster.
- **Handover Notes Draft**: Stored locally in `localStorage` (`hms_handover_draft`); never written to Supabase.
- **No Inserts or Deletes**: The app never inserts into or deletes from any table.

### The Only Database Write: `rooms.status`
All writes go through `updateRoomStatus` in `src/context/AppContext.tsx`, updating **only** the `status` column on a single room:
```ts
supabase.from('rooms').update({ status: newStatus }).eq('id', roomId).select()
```
Triggered only from:
- **Housekeeping**:
  - `Start Cleaning`: `dirty` → `cleaning`
  - `Mark Ready`: `cleaning` → `ready`
- **Room Status Management**:
  - `Apply Status Change` (confirmed via `ConfirmDialog`): sets `status` to `available`, `dirty`, `cleaning`, `ready`, or `maintenance` (`occupied` is excluded).

Row-level security (RLS) responses returning `0` rows are treated as `"Not allowed or room not found"`, and successful updates immediately re-fetch `rooms` from Supabase to keep all counters and badges synchronized.

---

## Pending Integration

The following features are intentionally disabled and marked **Pending integration**:
- **Front Desk Check-in / Check-out**: Disabled until the `workflow-gateway` is deployed.
- **Maintenance Issue Logging**: Disabled until a maintenance issues table schema is agreed upon in the database.

## n8n Automation (Module 4)

Workflows are in `n8n-workflows/`. Import each file in n8n via
Workflows → Import from File, then connect your own Supabase credential.

| Workflow | Purpose |
|---|---|
| HOTEL_M4_HOUSEKEEPING_TRIGGER | When a booking becomes `checked_out`: set the room to `dirty` and create a pending Housekeeping task |
| HOTEL_M4_ROOM_READY_CONFIRM | Room-ready confirmation flow |
| HOTEL_M4_MAINTENANCE_TASK | Maintenance task flow |

Flow: Supabase Database Webhook (bookings UPDATE) → n8n Webhook → IF → Supabase update/create.

Secrets (Supabase secret key) are stored only in n8n Credentials, never in this repo.
Screenshots: `docs/screenshots/`.
