-- ==============================================================================
-- Migration: 20261125000300_module3_configurable_webhook_dispatch.sql
-- Purpose:
--   1. Replace hardcoded rotating tunnel URLs (e.g. *.lhr.life / *.ngrok-free.dev)
--      in trigger DDL with a private runtime configuration table inaccessible to
--      anon and authenticated browser clients.
--   2. Support authenticated webhooks via x-webhook-secret, configurable timeout,
--      and firing ONLY when an inserted task is unassigned and pending.
--   3. Never commit secrets: operators set endpoint/secret out-of-band via SQL Editor.
-- ==============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.m3_webhook_config (
  key text PRIMARY KEY,
  endpoint_url text NOT NULL DEFAULT '',
  webhook_secret text NOT NULL DEFAULT '',
  timeout_ms integer NOT NULL DEFAULT 5000 CHECK (timeout_ms BETWEEN 1000 AND 10000),
  is_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;

INSERT INTO private.m3_webhook_config (key, endpoint_url, webhook_secret, timeout_ms, is_enabled)
VALUES ('hotel_m3_task_assignment', '', '', 5000, false)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_dispatch_m3_task_assignment_webhook()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_cfg private.m3_webhook_config%ROWTYPE;
  v_headers jsonb;
  v_payload jsonb;
BEGIN
  -- Only dispatch for pending, unassigned tasks
  IF NEW.assigned_employee_id IS NOT NULL OR NEW.status <> 'pending' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_cfg
  FROM private.m3_webhook_config
  WHERE key = 'hotel_m3_task_assignment';

  IF NOT FOUND
     OR NOT v_cfg.is_enabled
     OR NULLIF(TRIM(v_cfg.endpoint_url), '') IS NULL
     OR v_cfg.endpoint_url NOT LIKE 'https://%'
  THEN
    -- Skip cleanly when webhook endpoint is not configured; task stays pending
    -- for manual gateway assignment or scheduled reconciliation.
    RETURN NEW;
  END IF;

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'User-Agent', 'Supabase-M3-Webhook/1.0'
  );

  IF NULLIF(TRIM(v_cfg.webhook_secret), '') IS NOT NULL THEN
    v_headers := v_headers || jsonb_build_object('x-webhook-secret', v_cfg.webhook_secret);
  END IF;

  v_payload := jsonb_build_object(
    'type', 'INSERT',
    'table', 'tasks',
    'schema', 'public',
    'task_id', NEW.id,
    'record', row_to_json(NEW)
  );

  -- Prefer pg_net async HTTP post so inserts never block database transactions
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net') THEN
    EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := $4)'
      USING v_cfg.endpoint_url, v_payload, v_headers, v_cfg.timeout_ms;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Never abort task creation if webhook transport fails
    RAISE WARNING 'hms_m3_task_insert webhook dispatch warning for task %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER hms_m3_task_insert
AFTER INSERT ON public.tasks
FOR EACH ROW
WHEN (NEW.assigned_employee_id IS NULL AND NEW.status = 'pending')
EXECUTE FUNCTION public.fn_dispatch_m3_task_assignment_webhook();
