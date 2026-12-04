# Module 3 Bug-Fix & Final Security Review Report

This report documents both the initial Bug-Fix Phase (Items **A–J**) and the additional security, concurrency, and schema-alignment issues caught and fixed during the Final Implementation Review.

---

## 1. Additional Issues Caught & Fixed in Final Implementation Review

| # | Area | Issue Found During Review | Fix Implemented | Verification Tier |
| :--- | :--- | :--- | :--- | :--- |
| **R1** | `taskService.ts` ↔ Migration `000400` column mismatch | `taskService.ts` queried `from_status`/`to_status` on `task_events` (schema uses `old_status`/`new_status` + `actor_name`) and omitted `author_name`/`author_role` (`NOT NULL` + RLS `WITH CHECK`) when inserting into `task_internal_notes`, plus had a client-side `task_events.insert` fallback. | Aligned `taskService.ts` selects/inserts with `old_status`, `new_status`, `actor_name`, `author_name`, and `author_role`, and removed client-side `task_events.insert`. | **Real PGlite Postgres Integration Test** + Typecheck |
| **R2** | `SECURITY DEFINER` permissions & `search_path` | Standalone `SECURITY DEFINER` helpers (`resolve_m2_department_id`, `fn_recompute_guest_request_status`) inherited default `PUBLIC` execute grants, and several functions used `SET search_path = public` instead of `pg_catalog, public`. | Added migration `20261126000500`: set `search_path = pg_catalog, public` across all functions, revoked `EXECUTE` from `PUBLIC`/`anon` on all helpers, and restricted internal functions from `authenticated`. | **Real PGlite Postgres Integration Test** (`postgresRlsAndTriggers.integration.test.ts`) |
| **R3** | Audit event forging & session GUC spoofing | `fn_record_task_audit_event` previously read `hms.audit_actor_id` before `auth.uid()`, which could allow an authenticated session to spoof actor/source via `set_config`, and `task_events` relied only on missing RLS policies rather than explicit `REVOKE`. | Bound `fn_record_task_audit_event` strictly to `auth.uid()` and `'ui'` whenever `auth.uid() IS NOT NULL`, explicitly revoked `INSERT, UPDATE, DELETE, TRUNCATE` on `task_events` from `anon`/`authenticated`, and added admin-only `INSERT`/`DELETE` RLS on `tasks`. | **Real PGlite Postgres Integration Test** |
| **R4** | Concurrent assignment / reassignment race | `workflow-gateway` `assign_task`/`reassign_task` ran `.update(...).eq("id", taskId)` without a compare-and-swap predicate or row lock, risking overwriting concurrent assignments and duplicating `task_events` rows. | Added row-locked `rpc_m3_assign_or_reassign_task` (`FOR UPDATE` + `expected_previous_employee_id` check + atomic audit GUC context, `service_role` only) and compare-and-swap `.eq("assigned_employee_id", prev)` fallback in `workflow-gateway` (`409 concurrent_assignment_conflict`). | **Real PGlite Postgres + Edge Function Handler Integration Tests** |
| **R5** | Durable one-time overdue reassignment guard | One-time auto-reassignment relied only on `[REASSIGNED_ONCE]` text inside `notifications`. | Added `auto_reassigned_at` and `auto_reassigned_from` on `public.tasks` (protected from employee edits in `fn_enforce_task_lifecycle_and_columns`) and updated `HOTEL_M3_NOTIFICATIONS_ESCALATION.json` to check and stamp `auto_reassigned_at` + `task_events`. | **Real PGlite Postgres Integration Test** |
| **R6** | Shift boundary parity in n8n SQL | Both n8n workflows used closed `now() BETWEEN s.start_time AND s.end_time` instead of half-open `[start_time, end_time)`. | Updated both n8n JSONs to `s.start_time <= now() AND now() < s.end_time`, matching `shiftUtils.ts` and `workflow-gateway`. | **Static Workflow Test + Shift Unit Suite** |
| **R7** | `module3-ai-insights` `overview` auth, watermark & field mapping | `mode === "overview" && role !== "admin"` had an empty `if` block; watermark sliced only the first 15 tasks; response fields (`providerName`/`generatedAt`) differed from `aiInsightsService.ts` (`provider`/`generated_at`). | Enforced `403 forbidden_admin_only_overview` server-side, hashed full-dataset FNV-1a watermark, aligned response keys, and replaced control-char regex with `stripControlChars` (clearing lint warnings). | **Edge Function Handler Integration Test** (`edgeFunctions.integration.test.ts`) |
| **R8** | Seed script sanitization | `supabase/seed_test_data.sql` contained real shared-project profile UUIDs. | Replaced with synthetic placeholder UUIDs and zero PII. | **Secret & PII Scan** |

---

## 2. Original Bug-Fix Phase Summary (Items A–J)

| ID | Area | Status |
| :--- | :--- | :--- |
| **A** | Sidebar live counts, unread badge, admin-only visibility & route/service guards, no `role: null` fallthrough | **Verified Locally (UI + Service + Real Postgres RLS Tests)** |
| **B** | Localized Arabic notification fallbacks, formatted timestamps, task click resolution & toast deduplication | **Verified Locally (Unit + RTL Component Tests)** |
| **C** | n8n workflow `3/2/1` weights, shift preference, `responseNode`, `NULLIF` UUID cast, `[REASSIGNED_ONCE]` + `auto_reassigned_at`, backups | **Verified Locally (JSON + PGlite SQL) — Awaiting Live n8n Import Approval** |
| **D** | Honest `IntegrationHealthStatus` indicators replacing hardcoded `"System Online"` / `"Pending integration"` | **Verified Locally** |
| **E** | Connected `DataTable` pagination, server-side `getTasksPage`, M2 Category/Sentiment/Dept/Overdue-Only filters, URL sync | **Verified Locally (Unit + UI Tests)** |
| **F** | Admin-only duty toggle (`employees.is_active`) in UI, gateway, and Postgres RLS; accurate `isOnDuty` mapping | **Verified Locally (Service + Real Postgres RLS Tests)** |
| **G** | Private `private.m3_webhook_config` + `x-webhook-secret` replacing rotating `lhr.life` tunnel URLs | **Verified in PGlite Migration Test — Awaiting Live DB Deploy** |
| **H** | Arabic `SlaBadge` labels, preserved `dueAt: null` (never fabricating `now()`), periodic overdue clock refresh | **Verified Locally (Unit + UI Tests)** |
| **I** | Contract-gated manual task creation (`false` default) & no silent `401`/`403` gateway fallback bypass | **Verified Locally (Service + Real Postgres RLS Tests)** |
| **J** | Stale-session handling, lifecycle/timestamp guards, and automated regression + integration test suites | **Verified Locally (`34` automated tests)** |
