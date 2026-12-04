-- ==============================================================================
-- Migration: 20261125000100_module3_rls_and_lifecycle_guards.sql
-- Purpose:
--   1. Ensure security-definer helper functions (is_admin, current_employee_id,
--      current_department_id) exist with safe search_path.
--   2. Align Module 3 RLS policies on tasks, notifications, employees,
--      departments, shifts, and guest_requests with 02_Shared_Contract.md.
--   3. Enforce column-level and lifecycle transition integrity on public.tasks
--      so employees can ONLY mutate status and completed_at on their own tasks,
--      and completed_at is always stamped on completion and cleared otherwise.
--   4. Add pagination and SLA indexes for large task/notification datasets.
-- ==============================================================================

-- 1. Security-definer helper functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT id
  FROM public.employees
  WHERE profile_id = (SELECT auth.uid())
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT department_id
  FROM public.employees
  WHERE profile_id = (SELECT auth.uid())
    AND is_active = true
  LIMIT 1;
$$;

-- 2. Enable RLS on all Module 3 tables
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_requests ENABLE ROW LEVEL SECURITY;

-- 3. BEFORE UPDATE trigger enforcing column-level & lifecycle rules on public.tasks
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
  -- Service role / database triggers / n8n direct postgres connections have auth.uid() IS NULL
  IF v_uid IS NOT NULL AND NOT v_is_admin THEN
    -- Non-admin authenticated employees may ONLY modify status and completed_at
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

    -- Enforce allowed employee lifecycle transitions:
    -- pending/assigned -> in_progress -> completed, and any open -> cancelled
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION 'Completed or cancelled tasks cannot be reopened by staff.'
          USING ERRCODE = '23514';
      END IF;

      IF NOT (
        (OLD.status IN ('pending', 'assigned') AND NEW.status IN ('in_progress', 'cancelled'))
        OR (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'cancelled'))
      ) THEN
        RAISE EXCEPTION 'Invalid task status transition from % to %.', OLD.status, NEW.status
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  -- Canonical completed_at stamping & clearing for all callers
  IF NEW.status = 'completed' THEN
    IF NEW.completed_at IS NULL THEN
      NEW.completed_at := now();
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_m3_enforce_task_lifecycle
BEFORE UPDATE ON public.tasks
FOR EACH ROW
EXECUTE FUNCTION public.fn_enforce_task_lifecycle_and_columns();

-- 4. RLS Policies (idempotent creation; employees do NOT receive UPDATE on public.employees)
DO $$
BEGIN
  -- Departments (read-only for M3; managed by M5 Admin)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'departments' AND policyname = 'Authenticated users view departments') THEN
    CREATE POLICY "Authenticated users view departments"
      ON public.departments FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'departments' AND policyname = 'Admins manage departments') THEN
    CREATE POLICY "Admins manage departments"
      ON public.departments FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
  END IF;

  -- Employees (employees view colleagues; ONLY admins can mutate employees)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'employees' AND policyname = 'Employees view own record or admins view all') THEN
    CREATE POLICY "Employees view own record or admins view all"
      ON public.employees FOR SELECT TO authenticated USING ((profile_id = (SELECT auth.uid())) OR is_admin());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'employees' AND policyname = 'staff_read_colleagues') THEN
    CREATE POLICY "staff_read_colleagues"
      ON public.employees FOR SELECT TO authenticated USING (current_employee_id() IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'employees' AND policyname = 'Admins manage employees') THEN
    CREATE POLICY "Admins manage employees"
      ON public.employees FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
  END IF;

  -- Shifts (read access for staff and admins)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'shifts' AND policyname = 'staff_read_all_shifts') THEN
    CREATE POLICY "staff_read_all_shifts"
      ON public.shifts FOR SELECT TO authenticated USING (current_employee_id() IS NOT NULL OR is_admin());
  END IF;

  -- Tasks
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Employees view assigned tasks or admins view all') THEN
    CREATE POLICY "Employees view assigned tasks or admins view all"
      ON public.tasks FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = tasks.assigned_employee_id
            AND e.profile_id = (SELECT auth.uid())
        )
        OR is_admin()
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Employees update their assigned tasks') THEN
    CREATE POLICY "Employees update their assigned tasks"
      ON public.tasks FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = tasks.assigned_employee_id
            AND e.profile_id = (SELECT auth.uid())
            AND e.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = tasks.assigned_employee_id
            AND e.profile_id = (SELECT auth.uid())
            AND e.is_active = true
        )
        AND (status <> 'completed'::text OR completed_at IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Admins can update all tasks') THEN
    CREATE POLICY "Admins can update all tasks"
      ON public.tasks FOR UPDATE TO authenticated
      USING (is_admin())
      WITH CHECK (is_admin() AND (status <> 'completed'::text OR completed_at IS NOT NULL));
  END IF;

  -- Notifications (users read/mark-read own; admins read all)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'Users view own notifications') THEN
    CREATE POLICY "Users view own notifications"
      ON public.notifications FOR SELECT TO authenticated
      USING ((profile_id = (SELECT auth.uid())) OR is_admin());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'Users update own notification read status') THEN
    CREATE POLICY "Users update own notification read status"
      ON public.notifications FOR UPDATE TO authenticated
      USING (profile_id = (SELECT auth.uid()))
      WITH CHECK (profile_id = (SELECT auth.uid()));
  END IF;

  -- Guest requests linked to staff tasks/departments
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'guest_requests' AND policyname = 'staff_read_related_requests') THEN
    CREATE POLICY "staff_read_related_requests"
      ON public.guest_requests FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.tasks t
          WHERE t.request_id = guest_requests.id
            AND (t.assigned_employee_id = current_employee_id() OR t.department_id = current_department_id())
        )
      );
  END IF;
END
$$;

-- 5. Indexes supporting server-side pagination, filtering, and SLA monitoring
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status_created
  ON public.tasks (assigned_employee_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_unassigned_queue
  ON public.tasks (created_at DESC)
  WHERE assigned_employee_id IS NULL AND status NOT IN ('completed', 'cancelled');

CREATE INDEX IF NOT EXISTS idx_tasks_overdue_open
  ON public.tasks (due_at)
  WHERE status NOT IN ('completed', 'cancelled') AND due_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_profile_unread_created
  ON public.notifications (profile_id, is_read, created_at DESC);

-- 6. Ensure Realtime publication includes tasks and notifications
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tasks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;
