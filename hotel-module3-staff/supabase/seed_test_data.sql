-- ==============================================================================
-- MODULE 3: SYNTHETIC DEMO & WORKFLOW VERIFICATION SEED SCRIPT
-- Safe for local/staging testing only — uses synthetic UUIDs and zero real PII.
-- Never run destructive seed scripts on production data.
-- ==============================================================================

-- 1. Clean up any previous synthetic [TEST] rows
DELETE FROM public.notifications WHERE message LIKE '%[TEST]%' OR title LIKE '%[TEST]%';
DELETE FROM public.tasks WHERE title LIKE '[TEST]%' OR id IN (
  'a1111111-1111-4111-8111-111111111111',
  'd1111111-1111-4111-8111-111111111111',
  'e1111111-1111-4111-8111-111111111111',
  'e2222222-2222-4222-8222-222222222222'
);
DELETE FROM public.employees WHERE job_title LIKE '[TEST]%' OR id IN (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
);

-- 2. Note: Replace the placeholder profile_id and department_id values below
--    with synthetic test IDs in your isolated test environment before running.
-- Example:
-- INSERT INTO public.tasks (id, department_id, assigned_employee_id, title, description, priority, status, due_at)
-- VALUES (
--   'a1111111-1111-4111-8111-111111111111',
--   '00000000-0000-4000-8000-000000000001',
--   NULL,
--   '[TEST] Synthetic AC Inspection Room 302',
--   'Synthetic local test task for HOTEL_M3_TASK_ASSIGNMENT',
--   'high',
--   'pending',
--   now() + interval '3 hours'
-- );
