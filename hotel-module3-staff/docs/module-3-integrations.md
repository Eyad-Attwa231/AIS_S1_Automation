# Module 3 Cross-Module & Automation Integrations

## 1. Module 2 ↔ Module 3 (Guest Requests & Reverse Status Sync)

### Inbound (`Module 2 → Module 3`)
- When Module 2 classifies a row in `public.guest_requests` (`status = 'classified'`, `category`, `priority`, `ai_summary`, `sentiment`, `room_id`), Postgres trigger `fn_sync_guest_request_to_m3_task` (hardened in `20261125000200_module2_to_module3_bridge_hardening.sql`) resolves the target `departments.id` dynamically by category (`housekeeping`, `maintenance`, `room_service`, `complaint`/`other` → Management/Reception) and inserts a `pending` task with Shared Contract SLA offsets:
  - `urgent`: `+1 hour`
  - `high`: `+4 hours`
  - `normal`: `+24 hours`
  - `low`: `+48 hours`

### Outbound Reverse Synchronization (`Module 3 → Module 2`)
Implemented in `supabase/migrations/20261125000400_module3_reverse_sync_audit_and_notes.sql` (`fn_recompute_guest_request_status` + `trg_m3_sync_task_to_guest_request`):
- **Loop Prevention:** Checks `pg_trigger_depth()` and session guard `app.m3_syncing_guest_request = '1'`, updating `public.guest_requests` **only** when `status IS DISTINCT FROM v_target_status`.
- **Multi-Task Aggregation Rules (per `request_id`):**
  1. If any non-cancelled linked task is `in_progress` (or some tasks are `completed` while sibling tasks remain `pending`/`assigned`) → `guest_requests.status = 'processing'`. A guest request is **never** resolved prematurely while sibling tasks remain open.
  2. If **all** non-cancelled linked tasks are `completed` (and at least one non-cancelled task exists) → `guest_requests.status = 'resolved'` (preserving existing guest-facing resolution notifications without duplicates).
  3. If **all** linked tasks are `cancelled` → `guest_requests.status = 'cancelled'`.
  4. If a completed task is **reopened** (`completed → in_progress`) → `guest_requests.status` transitions back to `'processing'`.
  5. If all linked tasks are `pending`/`assigned` (or deleted while request remains open) → `'classified'`.

---

## 2. Module 4 → Module 3 (Shifts & Room Checkout)

- **Schema:** `public.shifts (id, employee_id, start_time timestamptz, end_time timestamptz, notes, created_at)` with `CHECK (end_time > start_time)` in `UTC`.
- **Shift Evaluation (`src/utils/shiftUtils.ts`, `workflow-gateway`, & n8n SQL):**
  - Uses half-open UTC interval `[start_time, end_time)` (`start_time <= now() AND now() < end_time`), cleanly supporting overnight shifts across midnight and exact shift-handover boundaries without double-counting.
  - **Eligibility Hierarchy:**
    1. Active (`is_active = true`) department staff currently `on_shift`, ordered by lowest priority-weighted workload (`urgent=3, high=2, normal=1, low=1`), lowest open count, and deterministic `employee.id`.
    2. When `public.shifts` has no scheduled rows for the department, falls back visibly to active (`is_active = true`) department staff (`unscheduled`), displaying a clear policy banner in the UI.
    3. Off-duty (`is_active = false`) staff are **never** eligible for automatic or manual assignment. If zero active staff exist in the department, the task remains `pending` (`no_eligible_staff`) and alerts administrators.

---

## 3. Module 5 & `workflow-gateway` Contract

- Department structure (`public.departments`) and employee onboarding (`create_employee`, `update_employee`, `set_employee_status`) belong to Module 5 / Admin authority.
- Browser code never calls n8n webhooks directly and never mutates `assigned_employee_id` directly by default; admin actions (`assign_task`, `reassign_task`, `auto_assign_pending`, `set_employee_status`) invoke `supabase/functions/workflow-gateway/index.ts` with JWT + `profiles.role === 'admin'` verification.
