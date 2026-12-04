-- ==============================================================================
-- Migration: 20261126000500_module3_security_concurrency_and_durable_guards.sql
-- Purpose:
--   1. Add durable one-time overdue reassignment columns (`auto_reassigned_at`,
--      `auto_reassigned_from`) on `public.tasks`, immutable by employees.
--   2. Harden all SECURITY DEFINER functions with `SET search_path = pg_catalog, public`
--      and revoke public/anon execution privileges on internal helper/trigger functions.
--   3. Prevent authenticated callers from spoofing `hms.audit_actor_id` or
--      `hms.audit_source` session GUCs in `fn_record_task_audit_event()`.
--   4. Explicitly revoke INSERT/UPDATE/DELETE on `public.task_events` from `anon`
--      and `authenticated` so audit events can never be forged, edited, or deleted
--      by ordinary users, and enforce admin-only INSERT/DELETE on `public.tasks`.
--   5. Provide atomic row-locked `rpc_m3_assign_or_reassign_task` (service_role only)
--      preventing concurrent assignment/reassignment overwrites and duplicate audit rows.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Durable One-Time Overdue Reassignment Guard Columns on public.tasks
-- ------------------------------------------------------------------------------
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS auto_reassigned_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS auto_reassigned_from uuid NULL REFERENCES public.employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_overdue_auto_reassign
  ON public.tasks (due_at)
  WHERE status = 'assigned' AND auto_reassigned_at IS NULL AND due_at IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Harden Role Helper Functions & Narrow Execution Permissions
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT e.id
  FROM public.employees e
  WHERE e.profile_id = (SELECT auth.uid())
    AND e.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT e.department_id
  FROM public.employees e
  WHERE e.profile_id = (SELECT auth.uid())
    AND e.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_employee_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_department_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_department_id() TO authenticated, service_role;

-- Internal standalone helper functions: never directly callable by anon or authenticated clients
ALTER FUNCTION public.resolve_m2_department_id(text, text) SET search_path = pg_catalog, public;
REVOKE ALL ON FUNCTION public.resolve_m2_department_id(text, text) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.fn_recompute_guest_request_status(uuid) SET search_path = pg_catalog, public;
REVOKE ALL ON FUNCTION public.fn_recompute_guest_request_status(uuid) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.fn_sync_m2_guest_request_to_m3_task() SET search_path = pg_catalog, public;
ALTER FUNCTION public.fn_sync_m2_feedback_to_m3_task() SET search_path = pg_catalog, public;
ALTER FUNCTION public.fn_dispatch_m3_task_assignment_webhook() SET search_path = pg_catalog, public, private;
ALTER FUNCTION public.fn_sync_m3_task_to_m2_request() SET search_path = pg_catalog, public;
ALTER FUNCTION public.fn_protect_task_events_append_only() SET search_path = pg_catalog, public;
ALTER FUNCTION public.fn_record_escalation_audit_from_notification() SET search_path = pg_catalog, public;
ALTER FUNCTION public.fn_record_note_added_audit() SET search_path = pg_catalog, public;

-- ------------------------------------------------------------------------------
-- 3. Harden Lifecycle & Column Guard (protects auto_reassigned_at / _from)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_enforce_task_lifecycle_and_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_is_admin boolean := public.is_admin();
BEGIN
  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id
       OR NEW.department_id IS DISTINCT FROM OLD.department_id
       OR NEW.assigned_employee_id IS DISTINCT FROM OLD.assigned_employee_id
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.priority IS DISTINCT FROM OLD.priority
       OR NEW.due_at IS DISTINCT FROM OLD.due_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.auto_reassigned_at IS DISTINCT FROM OLD.auto_reassigned_at
       OR NEW.auto_reassigned_from IS DISTINCT FROM OLD.auto_reassigned_from
    THEN
      RAISE EXCEPTION 'Employees may only update task status and completed_at.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'cancelled' THEN
        RAISE EXCEPTION 'Cancelled tasks can only be reopened by an administrator.'
          USING ERRCODE = '23514';
      END IF;

      IF NOT (
        (OLD.status IN ('pending', 'assigned') AND NEW.status IN ('in_progress', 'cancelled'))
        OR (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'assigned', 'cancelled'))
        OR (OLD.status = 'completed' AND NEW.status = 'in_progress')
      ) THEN
        RAISE EXCEPTION 'Invalid task status transition from % to %.', OLD.status, NEW.status
          USING ERRCODE = '23514';
      END IF;

      IF NEW.status = 'assigned' AND NEW.assigned_employee_id IS NULL THEN
        RAISE EXCEPTION 'Cannot move an unassigned task to assigned status.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  -- Preserve durable auto_reassigned_at once stamped unless explicitly reset by admin
  IF OLD.auto_reassigned_at IS NOT NULL AND NEW.auto_reassigned_at IS NULL AND v_uid IS NULL THEN
    NEW.auto_reassigned_at := OLD.auto_reassigned_at;
    NEW.auto_reassigned_from := OLD.auto_reassigned_from;
  END IF;

  -- Canonical completed_at stamping & clearing
  IF NEW.status = 'completed' THEN
    IF NEW.completed_at IS NULL OR OLD.status IS DISTINCT FROM 'completed' THEN
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Anti-Spoofing Audit Event Trigger Function
--    Ordinary authenticated sessions (`auth.uid() IS NOT NULL`) can NEVER override
--    actor identity or source via `hms.audit_*` session variables.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_record_task_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_jwt_uid uuid := (SELECT auth.uid());
  v_uid uuid;
  v_actor_name text := 'System Automation';
  v_actor_role text := 'system';
  v_source text;
  v_reason text := NULLIF(TRIM(COALESCE(current_setting('hms.audit_reason', true), '')), '');
  v_event_type text;
BEGIN
  IF v_jwt_uid IS NOT NULL THEN
    -- Direct authenticated client call: bind strictly to verified JWT uid & 'ui' source
    v_uid := v_jwt_uid;
    v_source := 'ui';
  ELSE
    -- Trusted backend / service_role / n8n / trigger context
    v_uid := NULLIF(current_setting('hms.audit_actor_id', true), '')::uuid;
    v_source := COALESCE(NULLIF(current_setting('hms.audit_source', true), ''), 'system');
    IF v_source NOT IN ('ui', 'workflow-gateway', 'n8n', 'db_trigger', 'system') THEN
      v_source := 'system';
    END IF;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(p.full_name, 'Staff User'), COALESCE(p.role, 'employee')
    INTO v_actor_name, v_actor_role
    FROM public.profiles p
    WHERE p.id = v_uid;
  ELSIF v_source = 'n8n' THEN
    v_actor_name := 'n8n Automation';
  ELSIF v_source = 'workflow-gateway' THEN
    v_actor_name := 'Workflow Gateway';
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.task_events (
      task_id,
      event_type,
      actor_profile_id,
      actor_name,
      actor_role,
      source,
      old_status,
      new_status,
      old_assignee_id,
      new_assignee_id,
      reason,
      metadata
    ) VALUES (
      NEW.id,
      'created',
      v_uid,
      v_actor_name,
      v_actor_role,
      CASE WHEN NEW.request_id IS NOT NULL AND v_uid IS NULL THEN 'db_trigger' ELSE v_source END,
      NULL,
      NEW.status,
      NULL,
      NEW.assigned_employee_id,
      v_reason,
      jsonb_build_object('priority', NEW.priority, 'request_id', NEW.request_id)
    );
    RETURN NEW;
  END IF;

  IF NEW.assigned_employee_id IS DISTINCT FROM OLD.assigned_employee_id THEN
    v_event_type := CASE
      WHEN OLD.assigned_employee_id IS NULL AND NEW.assigned_employee_id IS NOT NULL THEN 'assigned'
      ELSE 'reassigned'
    END;

    INSERT INTO public.task_events (
      task_id,
      event_type,
      actor_profile_id,
      actor_name,
      actor_role,
      source,
      old_status,
      new_status,
      old_assignee_id,
      new_assignee_id,
      reason
    ) VALUES (
      NEW.id,
      v_event_type,
      v_uid,
      v_actor_name,
      v_actor_role,
      v_source,
      OLD.status,
      NEW.status,
      OLD.assigned_employee_id,
      NEW.assigned_employee_id,
      v_reason
    );
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.assigned_employee_id IS NULL AND NEW.assigned_employee_id IS NOT NULL AND OLD.status = 'pending' AND NEW.status = 'assigned')
  THEN
    v_event_type := CASE
      WHEN NEW.status = 'completed' THEN 'resolved'
      WHEN NEW.status = 'cancelled' THEN 'cancelled'
      WHEN OLD.status IN ('completed', 'cancelled') AND NEW.status IN ('pending', 'assigned', 'in_progress') THEN 'reopened'
      ELSE 'status_changed'
    END;

    INSERT INTO public.task_events (
      task_id,
      event_type,
      actor_profile_id,
      actor_name,
      actor_role,
      source,
      old_status,
      new_status,
      old_assignee_id,
      new_assignee_id,
      reason
    ) VALUES (
      NEW.id,
      v_event_type,
      v_uid,
      v_actor_name,
      v_actor_role,
      v_source,
      OLD.status,
      NEW.status,
      OLD.assigned_employee_id,
      NEW.assigned_employee_id,
      v_reason
    );
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. Explicit Table Privilege & RLS Hardening
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.task_events FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.task_events FROM authenticated;
GRANT SELECT ON public.task_events TO authenticated, service_role;

REVOKE ALL ON public.task_internal_notes FROM PUBLIC, anon;
REVOKE UPDATE, TRUNCATE ON public.task_internal_notes FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.task_internal_notes TO authenticated, service_role;

REVOKE ALL ON public.tasks FROM PUBLIC, anon;
REVOKE ALL ON public.employees FROM PUBLIC, anon;
REVOKE ALL ON public.shifts FROM PUBLIC, anon;
REVOKE ALL ON public.notifications FROM PUBLIC, anon;

DO $$
BEGIN
  -- Defensive cleanup: drop any permissive prototype policies if legacy 20261104 script was ever run
  DROP POLICY IF EXISTS "Allow anon read for prototype demo tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow anon update for prototype demo tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow anon insert for prototype demo tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow authenticated staff to read tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow assigned staff or supervisors to update tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow creation of tasks" ON public.tasks;
  DROP POLICY IF EXISTS "Allow read task events" ON public.task_events;
  DROP POLICY IF EXISTS "Allow insert task events" ON public.task_events;
  DROP POLICY IF EXISTS "Allow anon read task events" ON public.task_events;
  DROP POLICY IF EXISTS "Allow anon insert task events" ON public.task_events;

  -- Ensure only administrators can INSERT or DELETE tasks via authenticated client
  -- (Frontend feature flags are never treated as security boundaries)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Admins can insert tasks'
  ) THEN
    CREATE POLICY "Admins can insert tasks"
      ON public.tasks FOR INSERT TO authenticated
      WITH CHECK (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Admins can delete tasks'
  ) THEN
    CREATE POLICY "Admins can delete tasks"
      ON public.tasks FOR DELETE TO authenticated
      USING (public.is_admin());
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- 6. Atomic Row-Locked Assignment / Reassignment RPC (service_role only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_m3_assign_or_reassign_task(
  p_task_id uuid,
  p_employee_id uuid,
  p_actor_profile_id uuid,
  p_mode text DEFAULT 'assign', -- 'assign' | 'reassign'
  p_expected_old_assignee_id uuid DEFAULT NULL,
  p_check_expected_old boolean DEFAULT false,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_emp record;
  v_next_status text;
BEGIN
  SELECT id, profile_id, is_active, department_id
  INTO v_emp
  FROM public.employees
  WHERE id = p_employee_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'employee_not_found');
  END IF;

  IF NOT COALESCE(v_emp.is_active, false) THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'employee_off_duty');
  END IF;

  SELECT *
  INTO v_task
  FROM public.tasks
  WHERE id = p_task_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'task_not_found');
  END IF;

  IF v_task.status IN ('completed', 'cancelled') THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'task_already_closed');
  END IF;

  IF p_mode = 'assign' AND v_task.assigned_employee_id IS NOT NULL THEN
    IF v_task.assigned_employee_id = p_employee_id THEN
      RETURN jsonb_build_object(
        'ok', true,
        'unchanged', true,
        'previous_employee_id', v_task.assigned_employee_id,
        'task', jsonb_build_object(
          'id', v_task.id,
          'title', v_task.title,
          'status', v_task.status,
          'assigned_employee_id', v_task.assigned_employee_id
        )
      );
    END IF;
    RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'concurrent_assignment_conflict');
  END IF;

  IF p_mode = 'reassign' AND p_check_expected_old THEN
    IF v_task.assigned_employee_id IS DISTINCT FROM p_expected_old_assignee_id THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'concurrent_assignment_conflict');
    END IF;
  END IF;

  IF v_task.assigned_employee_id = p_employee_id THEN
    RETURN jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'previous_employee_id', v_task.assigned_employee_id,
      'task', jsonb_build_object(
        'id', v_task.id,
        'title', v_task.title,
        'status', v_task.status,
        'assigned_employee_id', v_task.assigned_employee_id
      )
    );
  END IF;

  v_next_status := CASE WHEN v_task.status = 'in_progress' THEN 'in_progress' ELSE 'assigned' END;

  PERFORM set_config('hms.audit_actor_id', COALESCE(p_actor_profile_id::text, ''), true);
  PERFORM set_config('hms.audit_source', 'workflow-gateway', true);
  PERFORM set_config('hms.audit_reason', COALESCE(LEFT(TRIM(p_reason), 500), ''), true);

  UPDATE public.tasks
  SET assigned_employee_id = p_employee_id,
      status = v_next_status
  WHERE id = p_task_id;

  PERFORM set_config('hms.audit_reason', '', true);

  RETURN jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'previous_employee_id', v_task.assigned_employee_id,
    'assignee_profile_id', v_emp.profile_id,
    'task', jsonb_build_object(
      'id', v_task.id,
      'title', v_task.title,
      'status', v_next_status,
      'assigned_employee_id', p_employee_id
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_m3_assign_or_reassign_task(uuid, uuid, uuid, text, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_m3_assign_or_reassign_task(uuid, uuid, uuid, text, uuid, boolean, text) TO service_role;
