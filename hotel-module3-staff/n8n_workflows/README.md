# Module 3 — n8n Automation Workflows, Stable Tunnel Setup & Runbook

**Module:** Module 3 — Staff & Task Management  
**Owner:** Ziad Walid  
**Single Source of Truth:** Supabase PostgreSQL  

---

## 1. Workflow Specifications & Concurrency Guarantees

### Workflow 1: `HOTEL_M3_TASK_ASSIGNMENT` (`n8n_workflows/HOTEL_M3_TASK_ASSIGNMENT.json`)
- **Trigger:** `POST /webhook/hotel-m3-task-assignment` (`responseMode: "responseNode"`).
- **Webhook Authentication:** Validates `x-webhook-secret` against `$env.N8N_WEBHOOK_SECRET` whenever `N8N_WEBHOOK_SECRET` is set in n8n's environment (`401` if invalid/missing).
- **Priority-Weighted Workload Formula:**
  - `urgent` = **3**
  - `high` = **2**
  - `normal` = **1**
  - `low` = **1**
- **Module 4 Shift Awareness:** Prefers active employees in the matching `department_id` who are currently on shift (`now() BETWEEN shifts.start_time AND shifts.end_time`), breaking ties by lowest `workload_score`, lowest `active_tasks_count`, and deterministic `employee_id`.
- **Atomic Idempotency:** Performs `UPDATE public.tasks ... WHERE id = <uuid> AND assigned_employee_id IS NULL AND status = 'pending'` inside a single CTE alongside `INSERT INTO public.notifications ... WHERE NOT EXISTS (...)`. Concurrent webhook retries cannot overwrite an assignee or create duplicate `"New Task Assigned"` notifications.
- **No-Staff Fallback:** If no active staff member exists in the department, keeps the task in `pending` status and sends a deduplicated `"Unassigned Task Alert"` notification to admins (`02_Shared_Contract.md` Section 3).

### Workflow 2: `HOTEL_M3_NOTIFICATIONS_ESCALATION` (`n8n_workflows/HOTEL_M3_NOTIFICATIONS_ESCALATION.json`)
- **Trigger:** Schedule trigger every **15 minutes**.
- **SLA Breach Escalation:** Queries open tasks (`status IN ('assigned', 'in_progress') AND due_at < now()`) and inserts deduplicated 30-minute window alerts (`URGENT SLA BREACH:` for admins, `SLA Delayed Warning:` for the assigned employee).
- **Strictly One-Time Overdue Reassignment:**
  - Applies **only** when `status = 'assigned'` (not yet started) and no prior `[REASSIGNED_ONCE]` notification exists for `task_id`.
  - Selects a replacement active colleague in the same department using the same shift-first + priority-weighted workload (`3 / 2 / 1`) order.
  - Updates `tasks` and inserts `[REASSIGNED_ONCE]` notifications inside a single atomic CTE (`AND NOT EXISTS (... [REASSIGNED_ONCE] ...)`), preventing reassignment loops and concurrent duplicates.
  - If no replacement colleague is available, notifies admins once per 60-minute window (`Auto-Reassignment Unavailable:`).

---

## 2. Backup, Import, Activation & Verification Runbook

> **Pre-Import Backups:** Sanitized snapshots of the previously running Docker workflows (`Z9XArSn8DkFMR0Il` and `1Y1BAw3Mr82rpLUk`) are saved in `n8n_workflows/backups/`.

### Step 1: Back Up Live Workflows Before Importing
```bash
docker exec n8n n8n export:workflow --id=Z9XArSn8DkFMR0Il --output=/tmp/pre_import_task_assignment.json
docker exec n8n n8n export:workflow --id=1Y1BAw3Mr82rpLUk --output=/tmp/pre_import_escalation.json
```

### Step 2: Import Updated Workflow JSONs & Attach Credentials
1. Open n8n (`http://localhost:5678` or your hosted n8n URL).
2. Open **Workflows** $\rightarrow$ import `n8n_workflows/HOTEL_M3_TASK_ASSIGNMENT.json` and `n8n_workflows/HOTEL_M3_NOTIFICATIONS_ESCALATION.json`.
3. On each Postgres node, select your Supabase **Postgres** credential:
   - **Host:** `<your-supabase-pooler-host>`
   - **Database:** `postgres`
   - **User:** `postgres.<your-project-ref>`
   - **Password:** `<your-database-password>`
   - **Port:** `6543` (`SSL: Require`)
4. Toggle both workflows to **Active / Published** and save.
5. If importing via CLI into a running container, restart n8n (`docker restart n8n`) so active webhook/cron registrations reload.

---

## 3. Stable Webhook Connectivity (Replacing Rotating Free Tunnels)

Ephemeral SSH tunnels (such as unauthenticated `localhost.run`) rotate domains every ~10 minutes and disconnect on idle timeout, breaking Supabase $\rightarrow$ n8n webhooks. Use one of these stable setups instead:

### Option A: Cloudflare Named Tunnel (`cloudflared`) — Recommended for Self-Hosted Local Docker
1. Install `cloudflared` and authenticate once (`cloudflared tunnel login`).
2. Create a persistent named tunnel (`cloudflared tunnel create hotel-m3-n8n`) and route a stable HTTPS hostname (e.g. `https://n8n-m3.yourdomain.com` $\rightarrow$ `http://localhost:5678`).
3. Set `N8N_WEBHOOK_SECRET=<strong-random-secret>` on the `n8n` container environment.

### Option B: Cloud-Hosted n8n (Render / Railway / Fly.io / n8n Cloud)
1. Deploy the `n8nio/n8n` container with persistent storage and `WEBHOOK_URL=https://<your-hosted-n8n-domain>/` + `N8N_WEBHOOK_SECRET=<strong-random-secret>`.

### Configuring Supabase Without Hardcoding URLs in Migrations
After applying migration `supabase/migrations/20261125000300_module3_configurable_webhook_dispatch.sql`, set your endpoint and secret in the Supabase SQL Editor (stored in `private.m3_webhook_config`, inaccessible to `anon`/`authenticated`):

```sql
UPDATE private.m3_webhook_config
SET endpoint_url = 'https://<your-stable-n8n-domain>/webhook/hotel-m3-task-assignment',
    webhook_secret = '<your-matching-n8n-webhook-secret>',
    timeout_ms = 5000,
    is_enabled = true,
    updated_at = now()
WHERE key = 'hotel_m3_task_assignment';
```

---

## 4. Testing Supabase $\rightarrow$ n8n Connectivity & Idempotency

1. **Direct Webhook Health & Secret Test (`curl`):**
   ```bash
   curl -i -X POST "https://<your-stable-n8n-domain>/webhook/hotel-m3-task-assignment" \
     -H "Content-Type: application/json" \
     -H "x-webhook-secret: <your-matching-n8n-webhook-secret>" \
     -d '{"task_id":"00000000-0000-0000-0000-000000000000"}'
   ```
   - Expected response with valid secret and non-existent UUID: HTTP `200` `{"status":"skipped","message":"Task not found, already assigned, or no longer pending"}`.
   - Expected response with wrong secret (when `N8N_WEBHOOK_SECRET` is set): HTTP `401` `{"status":"rejected","message":"Invalid webhook secret or missing task_id"}`.

2. **Duplicate / Retry Idempotency Verification:**
   - Send the exact same `POST` payload twice concurrently for a `pending` task UUID:
     - First execution returns `{"status":"success","message":"Task assigned successfully",...}` and inserts exactly `1` `"New Task Assigned"` notification.
     - Second execution returns `{"status":"skipped",...}` (or `skipped_concurrent`) with `0` duplicate notifications.
