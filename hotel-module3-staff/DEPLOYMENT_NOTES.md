# Module 3 (`hotel-module3-staff`) — Deployment Notes

This document summarizes what is already live vs. what must still be deployed or configured later to take all Module 3 capabilities live against the shared Supabase project (`mgsbvvhegzucyehxsgwz`).

> **Important:** The frontend in `hotel-module3-staff/` is safe to deploy immediately against the **current** live database and `workflow-gateway` v27 because all undeployed database, Edge Function, and server-AI features are cleanly gated behind `false`-by-default feature flags.

---

## 1. Undeployed Database Migrations (`supabase/migrations/`)

Apply these five versioned migrations **in order** (after team approval) on Supabase Postgres:

1. `20261125000100_module3_rls_and_lifecycle_guards.sql` — Hardens RLS policies on `tasks` and `employees` and enforces valid task status lifecycle transitions + `completed_at` stamping/clearing.
2. `20261125000200_module2_to_module3_bridge_hardening.sql` — Hardens the forward Module 2 `guest_requests` → Module 3 `tasks` trigger bridge.
3. `20261125000300_module3_configurable_webhook_dispatch.sql` — Creates `private.m3_webhook_config` so Supabase → n8n webhook URLs/secrets are configurable in DB without hardcoded tunnel URLs in SQL.
4. `20261125000400_module3_reverse_sync_audit_and_notes.sql` — Adds M3 → M2 reverse status sync (`trg_m3_sync_task_to_guest_request`), durable append-only `public.task_events` audit ledger + triggers, and guest-isolated `public.task_internal_notes` + RLS.
5. `20261126000500_module3_security_concurrency_and_durable_guards.sql` — Adds `tasks.auto_reassigned_at` / `tasks.auto_reassigned_from`, hardens `SECURITY DEFINER` `search_path` and execution privileges, revokes direct client writes on `task_events`, and creates atomic row-locked `rpc_m3_assign_or_reassign_task`.

> **Skip on live shared DB:** `20261104_module3_staff_task_management.sql` is an early standalone prototype migration (`staff_profiles`, TitleCase enums) superseded by the live shared schema (`employees`, lowercase statuses). Do **not** apply `20261104` to the shared live database.

---

## 2. Undeployed Supabase Edge Functions (`supabase/functions/`)

- **`workflow-gateway` (local v28 candidate in `supabase/functions/workflow-gateway/index.ts`):**
  - **Currently deployed live:** v27 (natively implements `assign_task`, `set_employee_status`, `list_employees`, `create_employee`, `update_employee`, plus Module 1 pass-throughs `concierge_chat`, `booking_action`, `generate_insights`).
  - **What v28 adds (not yet deployed):** Native `reassign_task` (with optimistic concurrency check, previous-assignee notification, and reason recording via `rpc_m3_assign_or_reassign_task`) and `auto_assign_pending` (server-side shift-aware bulk assignment).
  - *Note:* Coordinate with Module 1 & Module 5 owners before deploying `workflow-gateway` because it is a shared Edge Function.
- **`module3-ai-insights` (`supabase/functions/module3-ai-insights/index.ts`):**
  - **Currently deployed live:** **Not deployed.**
  - **What it adds:** Authenticated, role-scoped, PII-redacted server-side AI insights proxy (`gemini` or OpenAI-compatible provider) with rate limiting, scoped caching, and strict JSON schema/HR-policy validation.

---

## 3. n8n Workflows State (`n8n_workflows/`)

> **Documentation only — no workflow has been migrated, imported, or activated during packaging.**

| File in `n8n_workflows/` | Role & Behavior | Credentials & Connections Required | Environment Variables Expected | Current Active / Deployment Status |
| :--- | :--- | :--- | :--- | :--- |
| `n8n_workflows/HOTEL_M3_TASK_ASSIGNMENT.json` | Webhook-triggered (`POST /webhook/hotel-m3-task-assignment`, `responseMode: responseNode`) shift-aware (`public.shifts` UTC `[start_time, end_time)`) & priority-weighted (`urgent=3, high=2, normal/low=1`) atomic task assignment with idempotency and admin no-staff alert. | Supabase **Postgres** credential (`port 6543`, `SSL: Require`); incoming HTTP header `x-webhook-secret`; Supabase DB webhook / `private.m3_webhook_config` pointing to `N8N_BASE_URL`. | `N8N_WEBHOOK_SECRET` (validated by workflow), `N8N_BASE_URL` (used by Supabase/gateway to reach n8n), `N8N_GATEWAY_SECRET` (used by `workflow-gateway` when forwarding), `WEBHOOK_URL` (on hosted n8n). | **Not deployed / not active.** Updated JSON has not been imported into production or cloud n8n; local Docker Desktop daemon is currently stopped on this workstation. |
| `n8n_workflows/HOTEL_M3_NOTIFICATIONS_ESCALATION.json` | 15-minute `scheduleTrigger` scanning overdue open tasks (`assigned`/`in_progress`, `due_at < now()`), inserting deduplicated 30m admin/staff SLA breach alerts, and performing a strictly one-time overdue reassignment for unstarted `assigned` tasks (`auto_reassigned_at` + `[REASSIGNED_ONCE]` guard). | Supabase **Postgres** credential (`port 6543`, `SSL: Require`). Depends on `tasks.auto_reassigned_at` and `public.task_events` from migrations `000400`–`000500` for full durable guard. | None required by the cron node itself (uses attached Postgres credential); hosted n8n still expects container env (`N8N_WEBHOOK_SECRET`, `WEBHOOK_URL`). | **Not deployed / not active.** Updated JSON has not been imported into production or cloud n8n; local Docker Desktop daemon is currently stopped on this workstation. |
| `n8n_workflows/backups/20261125_live_docker_HOTEL_M3_TASK_ASSIGNMENT.backup.json` | Historical sanitized snapshot of older local Docker workflow `Z9XArSn8DkFMR0Il` (captured `2026-11-25`, credentials stripped). **Do not import** — superseded by `HOTEL_M3_TASK_ASSIGNMENT.json`. | Historical backup only (originally used local Docker Supabase Postgres credential). | None (archive snapshot). | **Inactive / archived backup.** Local Docker Desktop daemon is currently stopped; snapshot is kept for rollback reference only. |
| `n8n_workflows/backups/20261125_live_docker_HOTEL_M3_NOTIFICATIONS_ESCALATION.backup.json` | Historical sanitized snapshot of older local Docker workflow `1Y1BAw3Mr82rpLUk` (10-minute interval, captured `2026-11-25`, credentials stripped). **Do not import** — superseded by `HOTEL_M3_NOTIFICATIONS_ESCALATION.json`. | Historical backup only (originally used local Docker Supabase Postgres credential). | None (archive snapshot). | **Inactive / archived backup.** Local Docker Desktop daemon is currently stopped; snapshot is kept for rollback reference only. |

**To activate n8n in production later:**
1. Host n8n on a persistent HTTPS domain (Cloudflare named tunnel or Render/Railway/Fly/n8n Cloud) — do not use rotating free SSH tunnels.
2. Set `N8N_WEBHOOK_SECRET` (and `WEBHOOK_URL`) on the n8n container, and set `N8N_BASE_URL` + `N8N_GATEWAY_SECRET` in Supabase Edge Function secrets.
3. Import `HOTEL_M3_TASK_ASSIGNMENT.json` and `HOTEL_M3_NOTIFICATIONS_ESCALATION.json`, attach the Supabase Postgres pooler credential (`port 6543`, SSL required), and activate both workflows.
4. After applying migration `20261125000300`, update `private.m3_webhook_config` with the persistent HTTPS endpoint URL and matching `webhook_secret`.

---

## 4. Required Environment Variable Names (No Secret Values)

### Frontend Hosting (Vercel / Netlify / Cloudflare Pages / Vite `.env`)
- **Required:**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
- **Optional Feature Flags (see Section 5):**
  - `VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE`
  - `VITE_ALLOW_DIRECT_ADMIN_FALLBACK`
  - `VITE_ENABLE_DB_AUDIT_NOTES`
  - `VITE_ENABLE_SERVER_AI_EDGE`
  - `VITE_ENABLE_EXTENDED_GATEWAY_ACTIONS`

### Backend / Supabase Edge Functions & n8n (Server-Only — Never Prefix with `VITE_`)
- **Supabase Gateway / n8n:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SERVICE_ROLE_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`), `N8N_BASE_URL`, `N8N_GATEWAY_SECRET`, `N8N_WEBHOOK_SECRET`
- **Server AI Edge Function (`module3-ai-insights`):** `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL` (optional), `AI_TIMEOUT_MS` (optional, default `12000`)

---

## 5. Feature Flags Off (`false`) by Default

All five optional frontend flags default to `false` so the app runs cleanly with zero 400/404 errors against the current live database and `workflow-gateway` v27:

| Flag | Default | Enable Only After |
| :--- | :---: | :--- |
| `VITE_ENABLE_DB_AUDIT_NOTES` | `false` | Migrations `20261125000400` & `20261126000500` are applied on live Supabase (enables `task_events` audit ledger, `Active Work Time` chart card, `task_internal_notes` UI, and M3→M2 reverse sync indicator). |
| `VITE_ENABLE_EXTENDED_GATEWAY_ACTIONS` | `false` | `workflow-gateway` v28 (`reassign_task`, `auto_assign_pending`) is deployed live (while `false`, frontend safely routes reassign and bulk auto-assign through live v27 `assign_task`). |
| `VITE_ENABLE_SERVER_AI_EDGE` | `false` | `module3-ai-insights` Edge Function is deployed and `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY` secrets are configured (while `false`, UI uses the local deterministic operational summary engine). |
| `VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE` | `false` | Team explicitly opts into manual admin task creation from the browser (disabled per Module 2 → Module 3 task creation contract). |
| `VITE_ALLOW_DIRECT_ADMIN_FALLBACK` | `false` | Local development only; keep `false` in production so admin assignments always pass through `workflow-gateway`. |
