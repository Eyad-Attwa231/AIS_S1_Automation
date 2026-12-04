# Module 3 Architecture & Security Model

## 1. High-Level Component Architecture

```mermaid
flowchart TD
    M2["Module 2: Guest Requests (AI Classified)"] -->|Trigger: fn_sync_guest_request_to_m3_task| DB[("Supabase Postgres (RLS Enabled)")]
    M4["Module 4: Shifts & Room Checkout"] -->|public.shifts + Checkout Task Trigger| DB
    DB -->|Webhook Dispatch: private.m3_webhook_config| N8N_ASSIGN["n8n: HOTEL_M3_TASK_ASSIGNMENT"]
    N8N_ESCAL["n8n: HOTEL_M3_NOTIFICATIONS_ESCALATION (15m)"] <-->|Idempotent SLA Scan & One-Time Reassign| DB
    UI["React 19 + TypeScript Frontend (LTR/RTL)"] <-->|Anon Key + User JWT + Realtime| DB
    UI -->|Admin Actions: assign / reassign / auto_assign / duty| GW["Edge Function: workflow-gateway"]
    UI -->|Scoped Analysis Request (No Client Keys)| AI_FN["Edge Function: module3-ai-insights"]
    GW -->|Service Role after JWT + Admin Check| DB
    AI_FN -->|RLS-Scoped Facts + Redacted Text| LLM["Configured AI Provider (Gemini / OpenAI-Compatible)"]
    DB -->|Reverse Sync Trigger: trg_m3_sync_task_to_guest_request| M2
```

---

## 2. Role & Authorization Matrix

| Capability | `guest` | `employee` | `admin` | Enforcement Layers |
| :--- | :---: | :---: | :---: | :--- |
| Access Module 3 Portal | Blocked | Allowed | Allowed | `App.tsx` Auth Gate + Postgres RLS |
| View Open Tasks & Sidebar Counts | None | Own assigned tasks only | All hotel tasks + Unassigned queue | `taskService`, `Sidebar`, Postgres `tasks` RLS |
| Update Task Status (`in_progress`, `completed`, reopen) | Blocked | Own assigned tasks (status & `completed_at` only) | All tasks | `taskLifecycle`, `trg_m3_enforce_task_lifecycle`, RLS |
| Manual Assign / Reassign / Bulk Auto-Assign | Blocked | Blocked (Hidden + Route + Gateway 403) | Allowed | `Sidebar`, `App.tsx`, `taskService`, `workflow-gateway` |
| Toggle Staff Duty (`employees.is_active`) | Blocked | Read-only (`Admin managed`) | Allowed | `DepartmentsPage`, `workflow-gateway`, `employees` RLS |
| Internal Staff Notes (`task_internal_notes`) | **Strictly Blocked** | Own assigned tasks (read/append) | All tasks (read/append) | `task_internal_notes` RLS (`role IN ('employee','admin')`) |
| Operational Audit Trail (`task_events`) | Blocked | Own assigned tasks (read-only) | All tasks (read-only) | Append-only DB triggers + `task_events` RLS |
| AI Task Checklist & Scoped Task Analysis | Blocked | Own assigned tasks | All tasks + Global AI Insights Page | `module3-ai-insights` JWT + RLS client |

---

## 3. Canonical Lifecycle & Transition Rules

- **Open Statuses:** `pending`, `assigned`, `in_progress`
- **Terminal Statuses:** `completed`, `cancelled`
- **Overdue Open Definition:** `status IN ('pending', 'assigned', 'in_progress') AND due_at IS NOT NULL AND due_at <= now()`. Completed and cancelled tasks are never counted as overdue open.
- **Allowed Transitions (`src/utils/taskLifecycle.ts` & DB Trigger `trg_m3_enforce_task_lifecycle`):**
  - `pending` → `assigned` (admin when assignee set), `in_progress`, `cancelled`
  - `assigned` → `in_progress`, `pending` (admin if unassigned), `cancelled`
  - `in_progress` → `completed` (stamps `completed_at = now()`), `assigned` (approved step-back), `cancelled`
  - `completed` → `in_progress` (approved reopen; clears `completed_at = NULL`), `assigned` (admin)
  - `cancelled` → `pending` / `assigned` (admin-only reopen; clears `completed_at = NULL`)

---

## 4. Audit Trail & Internal Notes Retention Policy

- **`public.task_events`:** Append-only operational ledger populated automatically by `AFTER INSERT OR UPDATE` triggers on `public.tasks` and `AFTER INSERT` on `public.task_internal_notes`. Captures `event_type`, `from_status`, `to_status`, `old_assignee_id`, `new_assignee_id`, `actor_profile_id`, `actor_role`, `source`, `reason`, and `created_at`. Neither `employee` nor `admin` has `UPDATE` or `DELETE` RLS policies on `task_events`; records cascade-delete only if the parent `tasks` row is purged by database administration.
- **`public.task_internal_notes`:** Append-only staff handover notes (`1..2000` characters). Protected by RLS (`role IN ('employee', 'admin')`), never joined or copied into `public.guest_requests` or guest `public.notifications`.
