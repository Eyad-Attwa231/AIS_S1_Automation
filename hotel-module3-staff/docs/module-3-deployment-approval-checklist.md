# Module 3 Live Deployment Approval Checklist

> **Status:** **LIVE DEPLOYMENT NOT YET EXECUTED** — Prepared for explicit team/owner review and sign-off before mutating live infrastructure.

---

## 1. Target Infrastructure

- **Supabase Project ID:** `mgsbvvhegzucyehxsgwz` (Shared Hotel Management System database & Edge Functions)
- **n8n Automation Instance:** Self-hosted Docker `n8n` container (`HOTEL_M3_TASK_ASSIGNMENT` ID `Z9XArSn8DkFMR0Il`, `HOTEL_M3_NOTIFICATIONS_ESCALATION` ID `1Y1BAw3Mr82rpLUk`) or hosted n8n instance behind a permanent HTTPS URL / Cloudflare Named Tunnel.

---

## 2. Exact Artifacts to Deploy

### A. Versioned SQL Migrations (in strict order)
1. `supabase/migrations/20261125000100_module3_rls_and_lifecycle_guards.sql`
2. `supabase/migrations/20261125000200_module2_to_module3_bridge_hardening.sql`
3. `supabase/migrations/20261125000300_module3_configurable_webhook_dispatch.sql`
4. `supabase/migrations/20261125000400_module3_reverse_sync_audit_and_notes.sql`
5. `supabase/migrations/20261126000500_module3_security_concurrency_and_durable_guards.sql`

> **Note:** Do **not** apply `supabase/migrations/20261104_module3_staff_task_management.sql` on the shared team project — it was the early Phase 1 standalone prototype schema prior to `02_Shared_Contract.md`.

### B. Supabase Edge Functions
1. `supabase/functions/workflow-gateway/index.ts` (preserves all deployed v27 M1/M4/M5 actions + adds concurrency-safe `assign_task`, `reassign_task`, and `auto_assign_pending`)
2. `supabase/functions/module3-ai-insights/index.ts` (server-side AI operational synthesis with JWT/RLS scoping, PII redaction, and HR safety filtering)

### C. n8n Workflow Definitions
1. `n8n_workflows/HOTEL_M3_TASK_ASSIGNMENT.json`
2. `n8n_workflows/HOTEL_M3_NOTIFICATIONS_ESCALATION.json`

---

## 3. Required Configuration Names (No Secret Values)

### Frontend Build/Runtime Environment (`.env` / Hosting Provider)
- `VITE_SUPABASE_URL` (public Supabase project URL)
- `VITE_SUPABASE_ANON_KEY` (publishable `anon` key only)
- `VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE` (`false` in production)
- `VITE_ALLOW_DIRECT_ADMIN_FALLBACK` (`false` in production)

### Supabase Edge Function Secrets (`supabase secrets set ...`)
- `SUPABASE_URL` (auto-injected by Supabase)
- `SUPABASE_ANON_KEY` (auto-injected by Supabase)
- `SUPABASE_SERVICE_ROLE_KEY` / `SERVICE_ROLE_KEY`
- `N8N_BASE_URL` (permanent HTTPS base URL for n8n)
- `N8N_GATEWAY_SECRET` (shared secret header between `workflow-gateway` and n8n)
- `AI_PROVIDER` (`gemini` or `openai_compatible`)
- `AI_API_KEY` (server-only provider key; never committed or prefixed with `VITE_`)
- `AI_MODEL` (e.g., `gemini-2.5-flash` or `gpt-4o-mini`)
- `AI_BASE_URL` (optional; required only for custom `openai_compatible` endpoints)
- `AI_TIMEOUT_MS` (optional; default `12000`)

### Postgres Private Webhook Config (`private.m3_webhook_config`)
- `endpoint_url` (`https://<stable-n8n-domain>/webhook/hotel-m3-task-assignment`)
- `webhook_secret` (matches `N8N_WEBHOOK_SECRET` in n8n container environment)
- `is_enabled` (`true` once stable HTTPS tunnel/host is live)

### n8n Runtime Environment
- `N8N_WEBHOOK_SECRET`
- Postgres credential bound to `HOTEL_M3_TASK_ASSIGNMENT` and `HOTEL_M3_NOTIFICATIONS_ESCALATION`

---

## 4. Pre-Deployment Backup & Recovery Plan

1. **Database Backup:** Take a logical schema + data snapshot via Supabase Dashboard Backups or `pg_dump --schema=public --schema=private` before applying migrations.
2. **Edge Function Backup:** Keep the verified v27 `workflow-gateway` snapshot (`git log` / Supabase Function deployment history) ready for instant 1-command redeployment if needed.
3. **n8n Workflow Backup:** Pre-import sanitized backups of live Docker workflows are already archived in:
   - `n8n_workflows/backups/20261125_live_docker_HOTEL_M3_TASK_ASSIGNMENT.backup.json`
   - `n8n_workflows/backups/20261125_live_docker_HOTEL_M3_NOTIFICATIONS_ESCALATION.backup.json`
   Also run `docker exec n8n n8n export:workflow --all --output=/tmp/pre_deploy_backup.json` immediately before importing.
4. **Rollback Procedure:**
   - **n8n:** Deactivate updated workflow in n8n UI and re-import `/tmp/pre_deploy_backup.json`.
   - **Webhook Trigger:** `UPDATE private.m3_webhook_config SET is_enabled = false WHERE key = 'hotel_m3_task_assignment';` (stops outbound DB webhooks immediately without affecting task inserts).
   - **Edge Functions:** Redeploy prior `workflow-gateway` version; unset `AI_API_KEY` to return `module3-ai-insights` to safe `not_configured` mode.

---

## 5. Exact Deployment Order

1. Complete pre-deployment backups (Step 4 above).
2. Apply SQL migrations `20261125000100` → `20261126000500` in order (`rpc_m3_assign_or_reassign_task`, `task_events`, `task_internal_notes`, `auto_reassigned_at`, and RLS/privilege guards must exist before Edge Function & n8n updates).
3. Set server-only Supabase Edge Function secrets (`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, etc.) and deploy `workflow-gateway` and `module3-ai-insights`.
4. Import `HOTEL_M3_TASK_ASSIGNMENT.json` and `HOTEL_M3_NOTIFICATIONS_ESCALATION.json` into n8n, bind the Postgres credential on all Postgres nodes, verify `N8N_WEBHOOK_SECRET`, and activate both workflows.
5. Update `private.m3_webhook_config` with the permanent HTTPS webhook URL and `webhook_secret`, setting `is_enabled = true`.
6. Deploy/build the frontend bundle and run post-deployment smoke tests.

---

## 6. Post-Deployment Smoke Tests

1. **RLS & Guest Isolation:** Sign in as `guest`, `employee`, and `admin` — confirm `guest` sees Access Denied and `0` rows from `tasks`/`task_events`/`task_internal_notes`; confirm `employee` sees only own assigned tasks and cannot call `assign_task` (`403`).
2. **M2 → M3 → M2 Round-Trip:** Create a synthetic `classified` guest request in staging → confirm a `pending` task is created, n8n assigns an active on-shift employee, moving to `in_progress` sets `guest_requests.status = 'processing'`, and completing sets `guest_requests.status = 'resolved'`.
3. **Audit & Internal Notes:** Post an internal note on a task and reassign the task with a reason → confirm `task_internal_notes` and `task_events` persist and render in the Task Details timeline.
4. **One-Time Escalation Guard:** Trigger `HOTEL_M3_NOTIFICATIONS_ESCALATION` on a synthetic overdue `assigned` task twice → confirm first run stamps `auto_reassigned_at` and reassigns once, and second run performs zero additional reassignments.
5. **Server AI Insights:** Click **Run Server AI Analysis** as Admin → confirm `verified_ai` status with `provider` & `model` metadata, and confirm PII is redacted in logs/prompts.
