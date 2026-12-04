# Module 3 Release Notes

## Version 2.0 — Bug-Fix Hardening, Operational Improvements & AI Operations Insights

### 1. Bug-Fix Phase (A–J)
- Replaced hardcoded Sidebar badges with exact role-scoped database counts (`openTasks`, `unassignedTasks`, `unreadNotifications`) and hid Admin-only views from employees across UI, routing, and service calls.
- Fixed blank Arabic notifications via `getLocalizedNotificationContent`, formatted timestamps per locale, wired notification clicks to mark read and open referenced tasks (with graceful warning toast if deleted/inaccessible), and deduplicated Realtime toasts.
- Fixed `taskService.mapTaskRow` null `due_at` handling (`dueAt: string | null`), added Arabic `SlaBadge` labels, and added automatic periodic overdue recalculation.
- Enforced Admin-only staff duty toggling (`employees.is_active`), gated manual browser task creation behind `VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE=false`, and prevented silent `401`/`403` gateway fallback bypasses.
- Added server-side pagination (`getTasksPage`), connected `Pagination` across all tables/lists, added `Department` / `M2 Category` / `Sentiment` / `Overdue Only` filters, and synchronized filters & page state in URL query parameters.
- Hardened n8n workflows (`HOTEL_M3_TASK_ASSIGNMENT` and `HOTEL_M3_NOTIFICATIONS_ESCALATION`) with `3/2/1` priority weights, `responseNode` webhook mode, `NULLIF` UUID cast fix, atomic concurrency guards, `[REASSIGNED_ONCE]` loop prevention, and sanitized Docker backups.

### 2. Operational Improvements (Part 1)
- **M3 → M2 Reverse Status Sync (`20261125000400`):** Loop-free multi-task Postgres trigger synchronizing `in_progress → processing` and all non-cancelled `completed → resolved` on `public.guest_requests`.
- **Module 4 Shift-Aware Assignment:** Half-open UTC `[start_time, end_time)` shift evaluation handling overnight shifts, shift handovers, missing shift schedules, and strict off-duty staff protection.
- **Manual Reassignment & Bulk Auto-Assign:** Admin `Reassign Employee` action with audit reason + staff notifications, and concurrency-safe `Auto-Assign Pending` with per-task partial-failure reporting.
- **Improved Kanban:** HTML5 drag-and-drop + keyboard-accessible forward/backward/reopen transitions, cancelled-column visibility toggle, and optimistic updates with automatic rollback.
- **Durable Audit Trail & Internal Notes:** Append-only `public.task_events` ledger and guest-isolated `public.task_internal_notes` (`role IN ('employee', 'admin')`).
- **Operational Analytics & Opt-in Alerts:** Admin charts for department volume, SLA compliance trends with sample size `n`, Lead Time vs Active Work Time, M2 request distribution, neutral staff capacity table, CSV export, and opt-in browser/audio alerts.

### 3. Server-Side AI Operations Insights (Part 2)
- Added `supabase/functions/module3-ai-insights/index.ts` (`gemini` & `openai_compatible`) with JWT + RLS enforcement, PII redaction, pseudonymous staff labels, `<untrusted_task_data>` prompt-injection sandboxing, strict schema + forbidden HR output filtering, rate limiting, and human-confirmed reassignment drafts.
- Added honest `AI Analysis Not Configured` banner + explicit opt-in `DEMO / DETERMINISTIC` preview when no server API key is configured.
