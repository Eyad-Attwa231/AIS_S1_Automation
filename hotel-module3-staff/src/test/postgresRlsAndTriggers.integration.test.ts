import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * REAL Isolated PostgreSQL 16 Integration Suite (powered by PGlite WASM Postgres).
 *
 * Executes actual PostgreSQL DDL, Migrations 20261125000100..20261126000500,
 * Row-Level Security (`anon`, `guest`, `employee`, `admin`), `SECURITY DEFINER`
 * `search_path` & `EXECUTE` permissions, M2 <-> M3 triggers, append-only `task_events`,
 * anti-spoofing audit capture, row-locked `rpc_m3_assign_or_reassign_task`, and
 * the exact SQL queries used by n8n workflows.
 */

const ADMIN_UID = '10000000-0000-4000-8000-000000000001';
const EMP1_UID = '10000000-0000-4000-8000-000000000002';
const EMP2_UID = '10000000-0000-4000-8000-000000000003';
const OFFDUTY_UID = '10000000-0000-4000-8000-000000000004';
const GUEST_UID = '10000000-0000-4000-8000-000000000005';

const DEPT_MAINT = '20000000-0000-4000-8000-000000000001';
const DEPT_HSK = '20000000-0000-4000-8000-000000000002';
const DEPT_MGMT = '20000000-0000-4000-8000-000000000003';

const EMP1_ID = '30000000-0000-4000-8000-000000000001';
const EMP2_ID = '30000000-0000-4000-8000-000000000002';
const OFFDUTY_EMP_ID = '30000000-0000-4000-8000-000000000003';

const ROOM_201_ID = '40000000-0000-4000-8000-000000000001';
const GUEST_ROW_ID = '50000000-0000-4000-8000-000000000001';

describe('Real PostgreSQL Migrations, RLS, Triggers & Concurrency Integration', () => {
  let db: PGlite;

  // Helper to run SQL inside a transaction impersonating a Supabase role + JWT uid
  async function runAsRole<T = Record<string, unknown>>(
    pgRole: 'anon' | 'authenticated' | 'service_role',
    jwtUid: string | null,
    sql: string,
    params: unknown[] = []
  ): Promise<{ rows: T[] }> {
    await db.exec('BEGIN');
    try {
      await db.exec(`SET LOCAL ROLE ${pgRole}`);
      if (jwtUid) {
        await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [jwtUid]);
      } else {
        await db.exec(`SELECT set_config('request.jwt.claim.sub', '', true)`);
      }
      const res = await db.query<T>(sql, params);
      await db.exec('COMMIT');
      return { rows: res.rows };
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  beforeAll(async () => {
    db = new PGlite();

    // 1. Bootstrap Supabase-compatible roles, auth.uid(), publication, and Shared Contract base tables
    await db.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN BYPASSRLS;
        END IF;
      END $$;

      CREATE SCHEMA IF NOT EXISTS auth;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $fn$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $fn$;

      CREATE PUBLICATION supabase_realtime;

      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY,
        full_name text NOT NULL,
        phone text,
        role text NOT NULL CHECK (role IN ('guest', 'employee', 'admin')),
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.departments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        description text,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.rooms (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        room_number text NOT NULL UNIQUE
      );

      CREATE TABLE public.guests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE
      );

      CREATE TABLE public.guest_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        guest_id uuid REFERENCES public.guests(id) ON DELETE SET NULL,
        room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
        category text,
        description text,
        priority text DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
        status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'classified', 'processing', 'resolved', 'cancelled')),
        ai_summary text,
        sentiment text CHECK (sentiment IN ('positive', 'neutral', 'negative')),
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.feedback (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        guest_id uuid REFERENCES public.guests(id) ON DELETE SET NULL,
        rating integer CHECK (rating BETWEEN 1 AND 5),
        comment text,
        sentiment text,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.employees (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
        job_title text,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.shifts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
        start_time timestamptz NOT NULL,
        end_time timestamptz NOT NULL,
        notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (end_time > start_time)
      );

      CREATE TABLE public.tasks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        request_id uuid REFERENCES public.guest_requests(id) ON DELETE SET NULL,
        department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
        assigned_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
        title text NOT NULL,
        description text,
        priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'assigned', 'in_progress', 'completed', 'cancelled')),
        due_at timestamptz,
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        title text NOT NULL,
        message text NOT NULL,
        is_read boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "Authenticated read profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
    `);

    // 2. Apply all 5 Module 3 migrations in exact chronological order
    const migrationFiles = [
      '20261125000100_module3_rls_and_lifecycle_guards.sql',
      '20261125000200_module2_to_module3_bridge_hardening.sql',
      '20261125000300_module3_configurable_webhook_dispatch.sql',
      '20261125000400_module3_reverse_sync_audit_and_notes.sql',
      '20261126000500_module3_security_concurrency_and_durable_guards.sql',
    ];

    for (const file of migrationFiles) {
      const sql = fs.readFileSync(
        path.resolve(process.cwd(), 'supabase', 'migrations', file),
        'utf8'
      );
      await db.exec(sql);
    }

    // 3. Seed synthetic test fixtures
    await db.exec(`
      INSERT INTO public.profiles (id, full_name, role) VALUES
        ('${ADMIN_UID}', 'Hotel Admin', 'admin'),
        ('${EMP1_UID}', 'Tech One', 'employee'),
        ('${EMP2_UID}', 'Tech Two', 'employee'),
        ('${OFFDUTY_UID}', 'Tech OffDuty', 'employee'),
        ('${GUEST_UID}', 'Sample Guest', 'guest');

      INSERT INTO public.departments (id, name, description) VALUES
        ('${DEPT_MAINT}', 'Maintenance', 'Engineering & HVAC'),
        ('${DEPT_HSK}', 'Housekeeping', 'Room cleaning'),
        ('${DEPT_MGMT}', 'Management', 'Guest relations');

      INSERT INTO public.rooms (id, room_number) VALUES
        ('${ROOM_201_ID}', '201');

      INSERT INTO public.guests (id, profile_id) VALUES
        ('${GUEST_ROW_ID}', '${GUEST_UID}');

      INSERT INTO public.employees (id, profile_id, department_id, job_title, is_active) VALUES
        ('${EMP1_ID}', '${EMP1_UID}', '${DEPT_MAINT}', 'HVAC Specialist', true),
        ('${EMP2_ID}', '${EMP2_UID}', '${DEPT_MAINT}', 'Electrician', true),
        ('${OFFDUTY_EMP_ID}', '${OFFDUTY_UID}', '${DEPT_MAINT}', 'Plumber', false);
    `);
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  it('blocks unauthenticated (anon) and guest accounts from reading or mutating Module 3 tables and internal RPCs', async () => {
    // 1. anon cannot read tasks or call SECURITY DEFINER helpers
    await expect(runAsRole('anon', null, 'SELECT * FROM public.tasks')).rejects.toThrow();
    await expect(runAsRole('anon', null, 'SELECT public.is_admin()')).rejects.toThrow();
    await expect(
      runAsRole(
        'authenticated',
        GUEST_UID,
        `SELECT public.fn_recompute_guest_request_status('${ROOM_201_ID}'::uuid)`
      )
    ).rejects.toThrow();
    await expect(
      runAsRole(
        'authenticated',
        ADMIN_UID,
        `SELECT public.rpc_m3_assign_or_reassign_task('${ROOM_201_ID}'::uuid, '${EMP1_ID}'::uuid, '${ADMIN_UID}'::uuid)`
      )
    ).rejects.toThrow();

    // 2. Seed a task via superuser/service_role and verify guest sees 0 rows across tasks, audit, notes, shifts
    await db.exec(`
      INSERT INTO public.tasks (id, department_id, assigned_employee_id, title, priority, status, due_at)
      VALUES ('60000000-0000-4000-8000-000000000001', '${DEPT_MAINT}', '${EMP1_ID}', 'Boiler Check', 'high', 'assigned', now() + interval '2 hours');
    `);

    const guestTasks = await runAsRole('authenticated', GUEST_UID, 'SELECT id FROM public.tasks');
    expect(guestTasks.rows).toHaveLength(0);

    const guestEvents = await runAsRole(
      'authenticated',
      GUEST_UID,
      'SELECT id FROM public.task_events'
    );
    expect(guestEvents.rows).toHaveLength(0);

    const guestShifts = await runAsRole('authenticated', GUEST_UID, 'SELECT id FROM public.shifts');
    expect(guestShifts.rows).toHaveLength(0);

    // Guest cannot insert internal staff notes
    await expect(
      runAsRole(
        'authenticated',
        GUEST_UID,
        `INSERT INTO public.task_internal_notes (task_id, author_profile_id, author_name, author_role, body)
         VALUES ('60000000-0000-4000-8000-000000000001', '${GUEST_UID}', 'Guest', 'employee', 'Sneaky note')`
      )
    ).rejects.toThrow();
  });

  it('enforces employee task scope, column-level restrictions, anti-spoofing audit capture, and append-only task_events', async () => {
    const taskId = '60000000-0000-4000-8000-000000000001';

    // EMP2 cannot see EMP1's task or post internal notes on it
    const emp2Tasks = await runAsRole('authenticated', EMP2_UID, 'SELECT id FROM public.tasks');
    expect(emp2Tasks.rows).toHaveLength(0);

    await expect(
      runAsRole(
        'authenticated',
        EMP2_UID,
        `INSERT INTO public.task_internal_notes (task_id, author_profile_id, author_name, author_role, body)
         VALUES ($1::uuid, $2::uuid, 'Tech Two', 'employee', 'Unauthorized note')`,
        [taskId, EMP2_UID]
      )
    ).rejects.toThrow();

    // EMP1 CANNOT modify priority, assigned_employee_id, or auto_reassigned_at
    await expect(
      runAsRole(
        'authenticated',
        EMP1_UID,
        `UPDATE public.tasks SET priority = 'urgent' WHERE id = $1::uuid`,
        [taskId]
      )
    ).rejects.toThrow(/only update task status and completed_at/i);

    // EMP1 attempts to spoof hms.audit_actor_id as ADMIN while updating status -> spoof MUST be ignored!
    await db.exec('BEGIN');
    await db.exec('SET LOCAL ROLE authenticated');
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [EMP1_UID]);
    await db.query(`SELECT set_config('hms.audit_actor_id', $1, true)`, [ADMIN_UID]);
    await db.query(`SELECT set_config('hms.audit_source', 'workflow-gateway', true)`);
    await db.query(`UPDATE public.tasks SET status = 'in_progress' WHERE id = $1::uuid`, [taskId]);
    await db.exec('COMMIT');

    const eventsRes = await runAsRole<{
      event_type: string;
      actor_profile_id: string;
      source: string;
      new_status: string;
    }>(
      'authenticated',
      EMP1_UID,
      `SELECT event_type, actor_profile_id, source, new_status
       FROM public.task_events
       WHERE task_id = $1::uuid AND new_status = 'in_progress'`,
      [taskId]
    );
    expect(eventsRes.rows).toHaveLength(1);
    expect(eventsRes.rows[0].actor_profile_id).toBe(EMP1_UID); // Verified anti-spoofing!
    expect(eventsRes.rows[0].source).toBe('ui');

    // Neither EMP1 nor ADMIN can forge, edit, or delete task_events!
    await expect(
      runAsRole(
        'authenticated',
        ADMIN_UID,
        `INSERT INTO public.task_events (task_id, event_type, actor_name, actor_role, source)
         VALUES ($1::uuid, 'resolved', 'Fake', 'admin', 'ui')`,
        [taskId]
      )
    ).rejects.toThrow();

    await expect(
      runAsRole(
        'authenticated',
        ADMIN_UID,
        `DELETE FROM public.task_events WHERE task_id = $1::uuid`,
        [taskId]
      )
    ).rejects.toThrow();

    // EMP1 can post an internal note on their assigned task, and Guests still see 0 notes
    await runAsRole(
      'authenticated',
      EMP1_UID,
      `INSERT INTO public.task_internal_notes (task_id, author_profile_id, author_name, author_role, body)
       VALUES ($1::uuid, $2::uuid, 'Tech One', 'employee', 'Replaced valve gasket')`,
      [taskId, EMP1_UID]
    );

    const guestNotes = await runAsRole(
      'authenticated',
      GUEST_UID,
      'SELECT * FROM public.task_internal_notes'
    );
    expect(guestNotes.rows).toHaveLength(0);
  });

  it('synchronizes M2 <-> M3 multi-task statuses without premature resolution or infinite trigger loops', async () => {
    const reqId = '70000000-0000-4000-8000-000000000001';

    // 1. Insert classified M2 guest_request -> forward trigger creates first M3 task automatically
    await db.query(
      `INSERT INTO public.guest_requests (id, guest_id, room_id, category, description, priority, status, ai_summary, sentiment)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'maintenance', 'AC is leaking water', 'urgent', 'classified', 'AC water leak in Room 201', 'negative')`,
      [reqId, GUEST_ROW_ID, ROOM_201_ID]
    );

    const tasksAfterInsert = await db.query<{ id: string; status: string; department_id: string }>(
      `SELECT id, status, department_id FROM public.tasks WHERE request_id = $1::uuid`,
      [reqId]
    );
    expect(tasksAfterInsert.rows).toHaveLength(1);
    expect(tasksAfterInsert.rows[0].department_id).toBe(DEPT_MAINT);
    const taskA = tasksAfterInsert.rows[0].id;

    // 2. Add a second sibling task (Housekeeping cleanup) linked to the same guest request
    const taskB = '70000000-0000-4000-8000-000000000099';
    await db.query(
      `INSERT INTO public.tasks (id, request_id, department_id, assigned_employee_id, title, priority, status)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'Mop water after AC fix', 'high', 'assigned')`,
      [taskB, reqId, DEPT_HSK, EMP1_ID]
    );

    // 3. Move taskA -> in_progress => guest_requests.status becomes 'processing'
    await db.query(`UPDATE public.tasks SET status = 'in_progress' WHERE id = $1::uuid`, [taskA]);
    let reqRow = await db.query<{ status: string }>(
      `SELECT status FROM public.guest_requests WHERE id = $1::uuid`,
      [reqId]
    );
    expect(reqRow.rows[0].status).toBe('processing');

    // 4. Complete taskA while taskB is still 'assigned' => MUST remain 'processing' (NOT prematurely resolved!)
    await db.query(`UPDATE public.tasks SET status = 'completed' WHERE id = $1::uuid`, [taskA]);
    reqRow = await db.query<{ status: string }>(
      `SELECT status FROM public.guest_requests WHERE id = $1::uuid`,
      [reqId]
    );
    expect(reqRow.rows[0].status).toBe('processing');

    // 5. Complete taskB => ALL non-cancelled tasks completed => 'resolved' + 1 guest notification
    await db.query(`UPDATE public.tasks SET status = 'completed' WHERE id = $1::uuid`, [taskB]);
    reqRow = await db.query<{ status: string }>(
      `SELECT status FROM public.guest_requests WHERE id = $1::uuid`,
      [reqId]
    );
    expect(reqRow.rows[0].status).toBe('resolved');

    const guestNotifs = await db.query<{ id: string }>(
      `SELECT id FROM public.notifications WHERE profile_id = $1::uuid AND title = 'Request Resolved'`,
      [GUEST_UID]
    );
    expect(guestNotifs.rows).toHaveLength(1);

    // 6. Reopen taskB (completed -> in_progress) => completed_at cleared AND guest_request reverts to 'processing'
    await db.query(`UPDATE public.tasks SET status = 'in_progress' WHERE id = $1::uuid`, [taskB]);
    const reopenedTask = await db.query<{ completed_at: string | null }>(
      `SELECT completed_at FROM public.tasks WHERE id = $1::uuid`,
      [taskB]
    );
    expect(reopenedTask.rows[0].completed_at).toBeNull();

    reqRow = await db.query<{ status: string }>(
      `SELECT status FROM public.guest_requests WHERE id = $1::uuid`,
      [reqId]
    );
    expect(reqRow.rows[0].status).toBe('processing');
  });

  it('prevents concurrent reassignment overwrites, rejects off-duty staff, and enforces durable one-time auto-reassignment', async () => {
    const raceTaskId = '80000000-0000-4000-8000-000000000001';
    await db.query(
      `INSERT INTO public.tasks (id, department_id, title, priority, status, due_at)
       VALUES ($1::uuid, $2::uuid, 'Overdue Chiller Alarm', 'urgent', 'pending', now() - interval '10 minutes')`,
      [raceTaskId, DEPT_MAINT]
    );

    // 1. Off-duty staff rejected by rpc_m3_assign_or_reassign_task
    const offDutyRes = await runAsRole<{ res: { ok: boolean; error: string } }>(
      'service_role',
      null,
      `SELECT public.rpc_m3_assign_or_reassign_task($1::uuid, $2::uuid, $3::uuid, 'assign') AS res`,
      [raceTaskId, OFFDUTY_EMP_ID, ADMIN_UID]
    );
    expect(offDutyRes.rows[0].res.ok).toBe(false);
    expect(offDutyRes.rows[0].res.error).toBe('employee_off_duty');

    // 2. First assign succeeds -> assigned to EMP1
    const assign1 = await runAsRole<{ res: { ok: boolean } }>(
      'service_role',
      null,
      `SELECT public.rpc_m3_assign_or_reassign_task($1::uuid, $2::uuid, $3::uuid, 'assign') AS res`,
      [raceTaskId, EMP1_ID, ADMIN_UID]
    );
    expect(assign1.rows[0].res.ok).toBe(true);

    // 3. Second concurrent `assign` for EMP2 fails with concurrent_assignment_conflict instead of overwriting!
    const assign2 = await runAsRole<{ res: { ok: boolean; error: string } }>(
      'service_role',
      null,
      `SELECT public.rpc_m3_assign_or_reassign_task($1::uuid, $2::uuid, $3::uuid, 'assign') AS res`,
      [raceTaskId, EMP2_ID, ADMIN_UID]
    );
    expect(assign2.rows[0].res.ok).toBe(false);
    expect(assign2.rows[0].res.error).toBe('concurrent_assignment_conflict');

    // 4. Stale `reassign` expecting `NULL` old assignee also fails with concurrent_assignment_conflict!
    const staleReassign = await runAsRole<{ res: { ok: boolean; error: string } }>(
      'service_role',
      null,
      `SELECT public.rpc_m3_assign_or_reassign_task($1::uuid, $2::uuid, $3::uuid, 'reassign', NULL, true, 'Stale UI state') AS res`,
      [raceTaskId, EMP2_ID, ADMIN_UID]
    );
    expect(staleReassign.rows[0].res.ok).toBe(false);
    expect(staleReassign.rows[0].res.error).toBe('concurrent_assignment_conflict');

    // 5. Execute durable n8n overdue one-time auto-reassignment SQL -> reassigns EMP1 -> EMP2 and stamps auto_reassigned_at
    const firstEscalation = await db.query<{ id: string }>(
      `WITH audit_ctx AS (
         SELECT set_config('hms.audit_source', 'n8n', true),
                set_config('hms.audit_reason', 'One-time automated overdue SLA reassignment', true)
       )
       UPDATE public.tasks t
       SET assigned_employee_id = $2::uuid,
           status = 'assigned',
           auto_reassigned_at = now(),
           auto_reassigned_from = t.assigned_employee_id
       FROM audit_ctx
       WHERE t.id = $1::uuid
         AND t.status = 'assigned'
         AND t.auto_reassigned_at IS NULL
       RETURNING t.id`,
      [raceTaskId, EMP2_ID]
    );
    expect(firstEscalation.rows).toHaveLength(1);

    // Even if notifications table is completely empty, a second n8n cycle CANNOT reassign again!
    await db.exec('DELETE FROM public.notifications');
    const secondEscalation = await db.query<{ id: string }>(
      `UPDATE public.tasks t
       SET assigned_employee_id = $2::uuid
       WHERE t.id = $1::uuid
         AND t.status = 'assigned'
         AND t.auto_reassigned_at IS NULL
       RETURNING t.id`,
      [raceTaskId, EMP1_ID]
    );
    expect(secondEscalation.rows).toHaveLength(0);
  });
});
