-- ==============================================================================
-- HOTEL MANAGEMENT SYSTEM - MODULE 3: STAFF & TASK MANAGEMENT
-- Database Schema Migration & Integration Standards
-- Responsible: Ziad Walid (Module 3 Owner)
-- ==============================================================================

-- 1. Create Enums (Strict adherence: do NOT rename or add statuses)
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_status_enum') THEN
    CREATE TYPE task_status_enum AS ENUM (
      'Pending',
      'Assigned',
      'In Progress',
      'Completed',
      'Cancelled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_priority_enum') THEN
    CREATE TYPE task_priority_enum AS ENUM (
      'Low',
      'Normal',
      'High',
      'Urgent'
    );
  END IF;
END $$;

-- 2. Departments Table (Master data owned by Module 5, read by Module 3)
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(10) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  name_ar VARCHAR(100) NOT NULL,
  description TEXT,
  description_ar TEXT,
  manager_name VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. Staff Profiles Table (Master data owned by Module 5, read by Module 3)
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name VARCHAR(100) NOT NULL,
  name_ar VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  role VARCHAR(100) NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  is_on_duty BOOLEAN DEFAULT true NOT NULL,
  phone VARCHAR(30),
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 4. Tasks Table (Core Table for Module 3: Staff & Task Management)
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_number VARCHAR(50) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  title_ar VARCHAR(255),
  description TEXT,
  status task_status_enum DEFAULT 'Pending' NOT NULL,
  priority task_priority_enum DEFAULT 'Normal' NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE RESTRICT,
  assigned_to UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
  room_number VARCHAR(20),
  guest_request_id VARCHAR(100), -- Foreign reference to Module 2 request
  source_module VARCHAR(100) NOT NULL, -- e.g. 'Module 2 (Guest Request)', 'Module 4 (Room Check-out)'
  sla_deadline_minutes INTEGER DEFAULT 60 NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_department_id ON public.tasks(department_id);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON public.tasks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON public.tasks(due_at);

-- 5. Task Events Table (Audit Log & Lifecycle Tracking)
CREATE TABLE IF NOT EXISTS public.task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  event_type VARCHAR(50) NOT NULL, -- 'Created', 'Assigned', 'StatusChanged', 'Escalated', 'CommentAdded'
  from_status task_status_enum,
  to_status task_status_enum,
  actor VARCHAR(100) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_task_events_task_id ON public.task_events(task_id);

-- 6. Enable Row Level Security (RLS)
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies
-- Read access for all authenticated staff
CREATE POLICY "Allow authenticated staff to read departments"
  ON public.departments FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated staff to read staff profiles"
  ON public.staff_profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated staff to read tasks"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow assigned staff or supervisors to update tasks"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow creation of tasks"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow read task events"
  ON public.task_events FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow insert task events"
  ON public.task_events FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Also allow public anon read during prototyping/demo
CREATE POLICY "Allow anon read for prototype demo tasks"
  ON public.tasks FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon update for prototype demo tasks"
  ON public.tasks FOR UPDATE
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert for prototype demo tasks"
  ON public.tasks FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon read departments"
  ON public.departments FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon read staff profiles"
  ON public.staff_profiles FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon read task events"
  ON public.task_events FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert task events"
  ON public.task_events FOR INSERT
  TO anon
  WITH CHECK (true);

-- 8. Enable Realtime Replication
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.task_events;

-- 9. Seed Baseline Data
INSERT INTO public.departments (id, code, name, name_ar, description, description_ar, manager_name)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'HSK', 'Housekeeping', 'خدمة الغرف والنظافة', 'Room cleaning, linen change, supplies replenishment', 'نظافة الغرف وتوفير المستلزمات', 'Mariam Adel'),
  ('22222222-2222-2222-2222-222222222222', 'MNT', 'Maintenance & Engineering', 'الصيانة والتشغيل', 'Electrical, plumbing, HVAC, repairs', 'معالجة الأعطال والتكييف والسباكة', 'Eng. Tamer Farouk'),
  ('33333333-3333-3333-3333-333333333333', 'FNB', 'Room Service & Dining', 'خدمة الطعام والمشروبات', 'In-room meals, dining amenities, minibar', 'توصيل الوجبات والمشروبات', 'Chef Hany Youssef'),
  ('44444444-4444-4444-4444-444444444444', 'FDK', 'Front Desk & Concierge', 'الاستقبال وخدمات النزلاء', 'Luggage, room keys, inquiries', 'الحقائب وكروت الغرف', 'Yasmine Mostafa')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.staff_profiles (id, name, name_ar, email, role, department_id, is_on_duty, phone)
VALUES
  ('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ahmed Mahmoud', 'أحمد محمود', 'ahmed.m@grandhotel.com', 'Senior Maintenance Tech', '22222222-2222-2222-2222-222222222222', true, '+20 101 234 5671'),
  ('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Sara Hassan', 'سارة حسن', 'sara.h@grandhotel.com', 'Housekeeping Specialist', '11111111-1111-1111-1111-111111111111', true, '+20 102 345 6782'),
  ('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Mohamed Tarek', 'محمد طارق', 'mohamed.t@grandhotel.com', 'Maintenance Electrician', '22222222-2222-2222-2222-222222222222', true, '+20 103 456 7893'),
  ('aaaaaaa4-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Nour El-Din', 'نور الدين علي', 'nour.a@grandhotel.com', 'Housekeeper Floor 3', '11111111-1111-1111-1111-111111111111', true, '+20 104 567 8904')
ON CONFLICT (email) DO NOTHING;
