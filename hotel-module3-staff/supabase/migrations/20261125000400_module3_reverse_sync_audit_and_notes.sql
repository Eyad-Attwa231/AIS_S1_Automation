-- ==============================================================================
-- Migration: 20261125000400_module3_reverse_sync_audit_and_notes.sql
-- Purpose:
--   1. Module 3 -> Module 2 reverse status synchronization on public.guest_requests
--      (in_progress -> processing, all non-cancelled completed -> resolved,
--      all cancelled -> cancelled, reopened/deleted -> classified/new) with
--      multi-task safety and loop prevention.
--   2. Allow controlled backward lifecycle transitions (in_progress -> assigned,
--      completed -> in_progress, admin cancelled -> pending) with consistent
--      completed_at stamping and clearing.
--   3. Durable append-only operational audit trail (public.task_events) captured
--      automatically by database triggers across UI, Gateway, and n8n actions.
--   4. Internal staff notes (public.task_internal_notes) strictly isolated from
--      guest accounts via RLS.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Update forward M2 -> M3 trigger function to prevent recursive sync loops
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_sync_m2_guest_request_to_m3_task()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room_number text;
  v_department_id uuid;
  v_priority text;
  v_clean_summary text;
  v_title text;
  v_description text;
  v_due_at timestamptz;
  v_existing_task_id uuid;
  v_is_complaint boolean;
BEGIN
  -- Loop guard: skip when reverse sync from public.tasks is updating guest_requests.status
  IF current_setting('hms.syncing_request_status', true) = '1' THEN
    RETURN NEW;
  END IF;

  -- On UPDATE, ignore status-only transitions into processing/resolved/cancelled
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IN ('processing', 'resolved', 'cancelled')
       AND NEW.category IS NOT DISTINCT FROM OLD.category
       AND NEW.ai_summary IS NOT DISTINCT FROM OLD.ai_summary
       AND NEW.priority IS NOT DISTINCT FROM OLD.priority
       AND NEW.sentiment IS NOT DISTINCT FROM OLD.sentiment
       AND NEW.description IS NOT DISTINCT FROM OLD.description
       AND NEW.room_id IS NOT DISTINCT FROM OLD.room_id
    THEN
      RETURN NEW;
    END IF;
  END IF;

  IF LOWER(COALESCE(NEW.status, '')) = 'classified'
     OR NULLIF(TRIM(NEW.category), '') IS NOT NULL
     OR NULLIF(TRIM(NEW.ai_summary), '') IS NOT NULL
     OR COALESCE(NEW.description, '') ILIKE '[Guest selected:%'
  THEN
    IF NEW.room_id IS NOT NULL THEN
      SELECT room_number INTO v_room_number
      FROM public.rooms
      WHERE id = NEW.room_id;
    END IF;

    v_department_id := public.resolve_m2_department_id(
      NEW.category,
      COALESCE(NEW.ai_summary, '') || ' ' || COALESCE(NEW.description, '')
    );

    v_is_complaint := (
      COALESCE(NEW.description, '') ILIKE '%complaint%'
      OR LOWER(COALESCE(NEW.category, '')) = 'complaint'
      OR LOWER(COALESCE(NEW.sentiment, '')) = 'negative'
    );

    v_priority := LOWER(COALESCE(NULLIF(TRIM(NEW.priority), ''), 'normal'));
    IF v_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
      v_priority := 'normal';
    END IF;
    IF v_priority = 'normal' AND v_is_complaint THEN
      v_priority := 'high';
    END IF;

    v_clean_summary := TRIM(
      REGEXP_REPLACE(
        COALESCE(NULLIF(TRIM(NEW.ai_summary), ''), NULLIF(TRIM(NEW.description), ''), 'Guest Request'),
        '^\s*\[Guest selected:[^\]]*\]\s*',
        '',
        'i'
      )
    );
    IF v_clean_summary IS NULL OR v_clean_summary = '' THEN
      v_clean_summary := 'Guest Request';
    END IF;

    IF v_is_complaint THEN
      IF v_room_number IS NOT NULL THEN
        v_title := '[Complaint • Room ' || v_room_number || '] ' || v_clean_summary;
      ELSE
        v_title := '[Complaint] ' || v_clean_summary;
      END IF;
    ELSE
      IF v_room_number IS NOT NULL THEN
        v_title := '[Room ' || v_room_number || '] ' || v_clean_summary;
      ELSE
        v_title := v_clean_summary;
      END IF;
    END IF;

    v_description := TRIM(
      COALESCE(NEW.description, '') ||
      CASE WHEN NULLIF(TRIM(NEW.ai_summary), '') IS NOT NULL
           THEN E'\nAI Summary: ' || TRIM(NEW.ai_summary)
           ELSE '' END ||
      CASE WHEN NULLIF(TRIM(NEW.category), '') IS NOT NULL
           THEN E'\nCategory: ' || TRIM(NEW.category)
           ELSE '' END ||
      CASE WHEN NULLIF(TRIM(NEW.sentiment), '') IS NOT NULL
           THEN E'\nSentiment: ' || TRIM(NEW.sentiment)
           ELSE '' END
    );

    v_due_at := CASE v_priority
      WHEN 'urgent' THEN now() + interval '1 hour'
      WHEN 'high'   THEN now() + interval '4 hours'
      WHEN 'low'    THEN now() + interval '48 hours'
      ELSE               now() + interval '24 hours'
    END;

    SELECT id INTO v_existing_task_id
    FROM public.tasks
    WHERE request_id = NEW.id
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_existing_task_id IS NULL THEN
      INSERT INTO public.tasks (
        request_id,
        department_id,
        title,
        description,
        priority,
        status,
        due_at
      ) VALUES (
        NEW.id,
        v_department_id,
        v_title,
        v_description,
        v_priority,
        'pending',
        v_due_at
      );
    ELSE
      UPDATE public.tasks
      SET
        department_id = v_department_id,
        title = v_title,
        description = v_description,
        priority = v_priority
      WHERE id = v_existing_task_id
        AND (
          department_id IS DISTINCT FROM v_department_id
          OR title IS DISTINCT FROM v_title
          OR description IS DISTINCT FROM v_description
          OR priority IS DISTINCT FROM v_priority
        );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Update lifecycle trigger to support approved backward transitions cleanly
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_enforce_task_lifecycle_and_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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
    THEN
      RAISE EXCEPTION 'Employees may only update task status and completed_at.'
        USING ERRCODE = '42501';
    END IF;

    -- Allowed employee transitions:
    -- Forward: pending/assigned -> in_progress -> completed
    -- Approved backward: in_progress -> assigned (if assigned), completed -> in_progress (reopen)
    -- Cancel: pending/assigned/in_progress -> cancelled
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

  -- Consistent completed_at stamping & clearing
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
-- 3. Reverse Status Sync: Module 3 (public.tasks) -> Module 2 (guest_requests)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_recompute_guest_request_status(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_total int := 0;
  v_non_cancelled int := 0;
  v_completed int := 0;
  v_in_progress int := 0;
  v_cancelled int := 0;
  v_target_status text;
  v_guest_profile_id uuid;
BEGIN
  IF p_request_id IS NULL THEN
    RETURN;
  END IF;

  -- Lock parent request row to serialize concurrent multi-task updates cleanly
  SELECT id, guest_id, status, category, ai_summary
  INTO v_req
  FROM public.guest_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status <> 'cancelled'),
    COUNT(*) FILTER (WHERE status = 'completed'),
    COUNT(*) FILTER (WHERE status = 'in_progress'),
    COUNT(*) FILTER (WHERE status = 'cancelled')
  INTO
    v_total,
    v_non_cancelled,
    v_completed,
    v_in_progress,
    v_cancelled
  FROM public.tasks
  WHERE request_id = p_request_id;

  IF v_total = 0 THEN
    -- All linked tasks were deleted: revert processing/resolved to classified or new
    IF v_req.status IN ('processing', 'resolved') THEN
      v_target_status := CASE
        WHEN NULLIF(TRIM(COALESCE(v_req.category, '')), '') IS NOT NULL
          OR NULLIF(TRIM(COALESCE(v_req.ai_summary, '')), '') IS NOT NULL
        THEN 'classified'
        ELSE 'new'
      END;
    ELSE
      v_target_status := v_req.status;
    END IF;
  ELSIF v_non_cancelled = 0 AND v_cancelled > 0 THEN
    -- Every linked task was cancelled
    v_target_status := CASE
      WHEN v_req.status = 'resolved' THEN 'resolved'
      ELSE 'cancelled'
    END;
  ELSIF v_completed = v_non_cancelled AND v_completed > 0 THEN
    -- Every active (non-cancelled) task linked to this request is completed
    v_target_status := 'resolved';
  ELSIF v_in_progress > 0 OR v_completed > 0 THEN
    -- At least one task is actively in progress, or partially completed across multiple tasks
    v_target_status := 'processing';
  ELSE
    -- Only pending/assigned tasks remain (e.g. reopened from completed/in_progress/cancelled)
    IF v_req.status IN ('processing', 'resolved', 'cancelled') THEN
      v_target_status := CASE
        WHEN NULLIF(TRIM(COALESCE(v_req.category, '')), '') IS NOT NULL
          OR NULLIF(TRIM(COALESCE(v_req.ai_summary, '')), '') IS NOT NULL
        THEN 'classified'
        ELSE 'new'
      END;
    ELSE
      v_target_status := v_req.status;
    END IF;
  END IF;

  IF v_target_status IS DISTINCT FROM v_req.status THEN
    PERFORM set_config('hms.syncing_request_status', '1', true);

    UPDATE public.guest_requests
    SET status = v_target_status
    WHERE id = p_request_id
      AND status IS DISTINCT FROM v_target_status;

    -- Preserve guest-facing notification contract when request transitions to resolved
    IF v_target_status = 'resolved' AND v_req.guest_id IS NOT NULL THEN
      SELECT g.profile_id INTO v_guest_profile_id
      FROM public.guests g
      WHERE g.id = v_req.guest_id
      LIMIT 1;

      IF v_guest_profile_id IS NOT NULL THEN
        INSERT INTO public.notifications (profile_id, title, message, is_read)
        SELECT
          v_guest_profile_id,
          'Request Resolved',
          'Your service request has been completed by our hotel team. Ref: ' || p_request_id::text,
          false
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.notifications n
          WHERE n.profile_id = v_guest_profile_id
            AND n.title = 'Request Resolved'
            AND n.message LIKE '%' || p_request_id::text || '%'
        );
      END IF;
    END IF;

    PERFORM set_config('hms.syncing_request_status', '0', true);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_sync_m3_task_to_m2_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.request_id IS NOT NULL THEN
      PERFORM public.fn_recompute_guest_request_status(OLD.request_id);
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.request_id IS DISTINCT FROM NEW.request_id AND OLD.request_id IS NOT NULL THEN
      PERFORM public.fn_recompute_guest_request_status(OLD.request_id);
    END IF;
    IF NEW.request_id IS NOT NULL AND (
      OLD.status IS DISTINCT FROM NEW.status
      OR OLD.request_id IS DISTINCT FROM NEW.request_id
    ) THEN
      PERFORM public.fn_recompute_guest_request_status(NEW.request_id);
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.request_id IS NOT NULL AND NEW.status IN ('in_progress', 'completed', 'cancelled') THEN
      PERFORM public.fn_recompute_guest_request_status(NEW.request_id);
    END IF;
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER trg_m3_sync_task_to_guest_request
AFTER INSERT OR UPDATE OF status, request_id OR DELETE ON public.tasks
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_m3_task_to_m2_request();

-- ------------------------------------------------------------------------------
-- 4. Durable, Append-Only Operational Audit Trail (public.task_events)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (
    event_type IN (
      'created',
      'assigned',
      'reassigned',
      'status_changed',
      'escalated',
      'resolved',
      'reopened',
      'cancelled',
      'note_added'
    )
  ),
  actor_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT 'System Automation',
  actor_role text NOT NULL DEFAULT 'system',
  source text NOT NULL DEFAULT 'system' CHECK (
    source IN ('ui', 'workflow-gateway', 'n8n', 'db_trigger', 'system')
  ),
  old_status text,
  new_status text,
  old_assignee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  new_assignee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_events_task_created
  ON public.task_events (task_id, created_at ASC);

ALTER TABLE public.task_events ENABLE ROW LEVEL SECURITY;

-- Block UPDATE and direct DELETE on audit rows (allow CASCADE delete only when parent task is deleted)
CREATE OR REPLACE FUNCTION public.fn_protect_task_events_append_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'task_events is an append-only audit log and cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- Permit cascade deletion only when parent task row no longer exists in public.tasks
    IF EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = OLD.task_id) THEN
      RAISE EXCEPTION 'task_events rows cannot be deleted while parent task exists.'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_protect_task_events_append_only
BEFORE UPDATE OR DELETE ON public.task_events
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_task_events_append_only();

-- Automatic DB trigger recording all task creations, assignments, reassignments, and status changes
CREATE OR REPLACE FUNCTION public.fn_record_task_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := COALESCE(
    NULLIF(current_setting('hms.audit_actor_id', true), '')::uuid,
    (SELECT auth.uid())
  );
  v_actor_name text := 'System Automation';
  v_actor_role text := 'system';
  v_source text := COALESCE(
    NULLIF(current_setting('hms.audit_source', true), ''),
    CASE WHEN (SELECT auth.uid()) IS NOT NULL THEN 'ui' ELSE 'system' END
  );
  v_reason text := NULLIF(TRIM(COALESCE(current_setting('hms.audit_reason', true), '')), '');
  v_event_type text;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(p.full_name, 'Staff User'), COALESCE(p.role, 'employee')
    INTO v_actor_name, v_actor_role
    FROM public.profiles p
    WHERE p.id = v_uid;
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

  -- Assignment / Reassignment audit event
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

  -- Status transition audit event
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

CREATE OR REPLACE TRIGGER trg_m3_record_task_audit_event
AFTER INSERT OR UPDATE ON public.tasks
FOR EACH ROW
EXECUTE FUNCTION public.fn_record_task_audit_event();

-- Capture SLA escalation notifications in task_events automatically
CREATE OR REPLACE FUNCTION public.fn_record_escalation_audit_from_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match text[];
  v_task_id uuid;
BEGIN
  IF NEW.title LIKE 'URGENT SLA BREACH:%'
     OR NEW.title LIKE 'Task Auto-Reassigned:%'
  THEN
    v_match := regexp_match(NEW.message, 'Ref:\s*([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})');
    IF v_match IS NOT NULL AND array_length(v_match, 1) >= 1 THEN
      v_task_id := v_match[1]::uuid;
      IF EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = v_task_id)
         AND NOT EXISTS (
           SELECT 1
           FROM public.task_events te
           WHERE te.task_id = v_task_id
             AND te.event_type = 'escalated'
             AND te.created_at > now() - interval '25 minutes'
         )
      THEN
        INSERT INTO public.task_events (
          task_id,
          event_type,
          actor_name,
          actor_role,
          source,
          reason
        ) VALUES (
          v_task_id,
          'escalated',
          'SLA Escalation Monitor',
          'system',
          'n8n',
          NEW.title
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_m3_record_escalation_audit
AFTER INSERT ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.fn_record_escalation_audit_from_notification();

-- ------------------------------------------------------------------------------
-- 5. Internal Staff Notes (public.task_internal_notes) — Strictly Hidden from Guests
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_internal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  author_name text NOT NULL,
  author_role text NOT NULL CHECK (author_role IN ('employee', 'admin')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_internal_notes_task_created
  ON public.task_internal_notes (task_id, created_at ASC);

ALTER TABLE public.task_internal_notes ENABLE ROW LEVEL SECURITY;

-- Record audit event when an internal note is added (without exposing note body to guest tables)
CREATE OR REPLACE FUNCTION public.fn_record_note_added_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.task_events (
    task_id,
    event_type,
    actor_profile_id,
    actor_name,
    actor_role,
    source,
    metadata
  ) VALUES (
    NEW.task_id,
    'note_added',
    NEW.author_profile_id,
    NEW.author_name,
    NEW.author_role,
    'ui',
    jsonb_build_object('note_id', NEW.id)
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_m3_record_note_added
AFTER INSERT ON public.task_internal_notes
FOR EACH ROW
EXECUTE FUNCTION public.fn_record_note_added_audit();

-- RLS Policies for task_events and task_internal_notes (Guests strictly excluded)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'task_events' AND policyname = 'Staff view assigned task events or admins view all') THEN
    CREATE POLICY "Staff view assigned task events or admins view all"
      ON public.task_events FOR SELECT TO authenticated
      USING (
        public.is_admin()
        OR EXISTS (
          SELECT 1
          FROM public.tasks t
          JOIN public.employees e ON e.id = t.assigned_employee_id
          WHERE t.id = task_events.task_id
            AND e.profile_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'task_internal_notes' AND policyname = 'Staff view notes on assigned tasks or admins view all') THEN
    CREATE POLICY "Staff view notes on assigned tasks or admins view all"
      ON public.task_internal_notes FOR SELECT TO authenticated
      USING (
        public.is_admin()
        OR EXISTS (
          SELECT 1
          FROM public.tasks t
          JOIN public.employees e ON e.id = t.assigned_employee_id
          WHERE t.id = task_internal_notes.task_id
            AND e.profile_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'task_internal_notes' AND policyname = 'Staff add notes to assigned tasks or admins add to any') THEN
    CREATE POLICY "Staff add notes to assigned tasks or admins add to any"
      ON public.task_internal_notes FOR INSERT TO authenticated
      WITH CHECK (
        author_profile_id = (SELECT auth.uid())
        AND (
          (public.is_admin() AND author_role = 'admin')
          OR (
            author_role = 'employee'
            AND EXISTS (
              SELECT 1
              FROM public.tasks t
              JOIN public.employees e ON e.id = t.assigned_employee_id
              WHERE t.id = task_internal_notes.task_id
                AND e.profile_id = (SELECT auth.uid())
                AND e.is_active = true
            )
          )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'task_internal_notes' AND policyname = 'Admins can delete inappropriate internal notes') THEN
    CREATE POLICY "Admins can delete inappropriate internal notes"
      ON public.task_internal_notes FOR DELETE TO authenticated
      USING (public.is_admin());
  END IF;
END
$$;
