# Module 3 Setup & Deployment Guide

## 1. Prerequisites

- **Node.js:** v20+ and npm v10+
- **Supabase Project:** Postgres 15+, Auth, Realtime (`tasks` and `notifications` in `supabase_realtime` publication), and Edge Functions
- **n8n (Optional for Background Automation):** Docker (`n8nio/n8n`) or n8n Cloud

---

## 2. Frontend Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Set the public browser variables in `.env`:
   ```dotenv
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-supabase-anon-public-key>
   VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE=false
   VITE_ALLOW_DIRECT_ADMIN_FALLBACK=false
   ```
   > **Security Rule:** Never put `SUPABASE_SERVICE_ROLE_KEY`, database passwords, webhook secrets, or `AI_API_KEY` inside `.env` or any `VITE_*` variable.

3. Install packages and start Vite:
   ```bash
   npm install
   npm run dev
   ```

---

## 3. Database Migrations (Versioned SQL)

Apply the versioned SQL migrations in chronological order via Supabase CLI (`supabase db push`) or approved SQL Editor execution:

1. `supabase/migrations/20261125000100_module3_rls_and_lifecycle_guards.sql` — Role helpers (`is_admin`, `current_employee_id`), RLS policies, `trg_m3_enforce_task_lifecycle`, and composite indexes for pagination/SLA scans.
2. `supabase/migrations/20261125000200_module2_to_module3_bridge_hardening.sql` — Dynamic department lookup and Shared Contract SLA offsets (`urgent +1h`, `high +4h`, `normal +24h`, `low +48h`).
3. `supabase/migrations/20261125000300_module3_configurable_webhook_dispatch.sql` — Private `private.m3_webhook_config` table (locked from `anon`/`authenticated`) + `x-webhook-secret` webhook dispatcher replacing rotating `lhr.life` URLs.
4. `supabase/migrations/20261125000400_module3_reverse_sync_audit_and_notes.sql` — Loop-free Module 3 → Module 2 reverse status sync (`trg_m3_sync_task_to_guest_request`), append-only `public.task_events`, and guest-isolated `public.task_internal_notes`.

---

## 4. Supabase Edge Functions Deployment

Deploy both Edge Functions when team approval is granted:

```bash
supabase functions deploy workflow-gateway
supabase functions deploy module3-ai-insights
```

Configure server-side secrets in Supabase (`supabase secrets set ...`):
- `N8N_WEBHOOK_BASE_URL` (optional if routing n8n webhooks through gateway)
- `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` (see [`docs/module-3-ai-setup.md`](./module-3-ai-setup.md))

---

## 5. Stable n8n Webhook Connectivity (Replacing Ephemeral Tunnels)

Ephemeral `localhost.run` (`*.lhr.life`) or free `ngrok` URLs rotate on every restart and break Postgres `pg_net` triggers. Use one of two production-grade options:

1. **n8n Cloud / Hosted VPS:** Use your permanent HTTPS webhook base URL (`https://<instance>.app.n8n.cloud/webhook/hotel-m3-assign`).
2. **Self-Hosted Docker n8n + Cloudflare Named Tunnel:**
   ```bash
   cloudflared tunnel create hotel-m3-n8n
   cloudflared tunnel route dns hotel-m3-n8n n8n.<your-domain>.com
   cloudflared tunnel run --url http://localhost:5678 hotel-m3-n8n
   ```

Then register the permanent URL and shared header secret in Postgres (service-role / SQL Editor only):
```sql
UPDATE private.m3_webhook_config
SET assignment_webhook_url = 'https://n8n.<your-domain>.com/webhook/hotel-m3-assign',
    webhook_secret = '<strong-random-secret>',
    is_enabled = true,
    updated_at = now()
WHERE id = 1;
```
See [`n8n_workflows/README.md`](../n8n_workflows/README.md) for the complete n8n backup, import, activation, and verification runbook.
