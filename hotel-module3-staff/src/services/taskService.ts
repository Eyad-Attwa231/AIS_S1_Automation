import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type {
  TaskItem,
  StaffMember,
  Department,
  NotificationItem,
  ShiftRecord,
  TaskLifecycleEvent,
  TaskInternalNote,
  BulkAssignResponse,
  BulkAssignItemResult,
} from '../types/module3';
import type { TaskStatus, TaskPriority } from '../types/task';
import {
  computeCompletedAtForTransition,
  isOpenTaskStatus,
  isTaskOverdueOpen,
  isValidStatusTransition,
} from '../utils/taskLifecycle';
import {
  computeEmployeeWorkloadsAndShifts,
  evaluateEmployeeShift,
  rankCandidatesForDepartment,
} from '../utils/shiftUtils';
import { isStaleAuthErrorMessage } from './authService';

export interface DashboardStats {
  total: number;
  pending: number;
  assigned: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  overdue: number;
}

export interface SidebarCounts {
  openTasksCount: number;
  unassignedTasksCount: number;
  unreadNotificationsCount: number;
}

export interface PaginatedTasksResult {
  data: TaskItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  error?: string;
}

export interface RealtimeChangePayload<T = Record<string, any>> {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | string;
  new: T;
  old: Partial<T>;
}

export interface RawTaskRow {
  id: string;
  request_id?: string | null;
  department_id: string;
  assigned_employee_id?: string | null;
  title: string;
  description?: string | null;
  priority?: string | null;
  status?: string | null;
  due_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  departments?: {
    id?: string;
    name?: string | null;
    description?: string | null;
  } | null;
  employees?: {
    id: string;
    job_title?: string | null;
    is_active?: boolean | null;
    profiles?: {
      id?: string;
      full_name?: string | null;
      phone?: string | null;
      role?: string | null;
    } | null;
  } | null;
  guest_requests?: {
    id?: string;
    category?: string | null;
    description?: string | null;
    ai_summary?: string | null;
    sentiment?: string | null;
    status?: string | null;
    room_id?: string | null;
    rooms?: {
      room_number?: string | null;
    } | null;
  } | null;
}

const TASK_SELECT_WITH_GUEST_REQUESTS = `
  id,
  request_id,
  department_id,
  assigned_employee_id,
  title,
  description,
  priority,
  status,
  due_at,
  completed_at,
  created_at,
  departments:department_id (
    id,
    name,
    description
  ),
  employees:assigned_employee_id (
    id,
    job_title,
    is_active,
    profiles:profile_id (
      id,
      full_name,
      phone,
      role
    )
  ),
  guest_requests:request_id (
    id,
    category,
    description,
    ai_summary,
    sentiment,
    status,
    room_id,
    rooms:room_id (
      room_number
    )
  )
`;

const TASK_SELECT_WITHOUT_GUEST_REQUESTS = `
  id,
  request_id,
  department_id,
  assigned_employee_id,
  title,
  description,
  priority,
  status,
  due_at,
  completed_at,
  created_at,
  departments:department_id (
    id,
    name,
    description
  ),
  employees:assigned_employee_id (
    id,
    job_title,
    is_active,
    profiles:profile_id (
      id,
      full_name,
      phone,
      role
    )
  )
`;

const isMockTestText = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().startsWith('[TEST]');

const containsMockTestText = (value: unknown): boolean =>
  typeof value === 'string' && value.toUpperCase().includes('[TEST]');

const isMissingRelationError = (error: { code?: string; message?: string } | null | undefined): boolean => {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /relation .* does not exist|could not find the table/i.test(error.message || '')
  );
};

const extractGatewayErrorMessage = async (
  error: unknown,
  gatewayData?: Record<string, unknown> | null
): Promise<string> => {
  if (gatewayData && typeof gatewayData.error === 'string' && gatewayData.error.trim()) {
    return gatewayData.error.trim();
  }

  const errObj = error as {
    message?: string;
    context?: { clone?: () => { json?: () => Promise<unknown> }; json?: () => Promise<unknown> };
  } | null;

  try {
    const ctx = errObj?.context;
    const payload =
      typeof ctx?.clone === 'function'
        ? await ctx.clone().json?.()
        : typeof ctx?.json === 'function'
        ? await ctx.json()
        : null;
    if (payload && typeof payload === 'object' && typeof (payload as Record<string, unknown>).error === 'string') {
      return String((payload as Record<string, unknown>).error).trim();
    }
  } catch {
    // Ignore non-JSON error responses
  }

  return String(errObj?.message || '');
};

const isAuthOrForbiddenGatewayError = (
  error: unknown,
  gatewayData?: Record<string, unknown> | null
): { isAuthOrForbidden: boolean; message?: string } => {
  const errObj = error as { message?: string; context?: { status?: number } } | null;
  const status = errObj?.context?.status;
  const msg = String(gatewayData?.error || errObj?.message || '');

  if (
    status === 401 ||
    status === 403 ||
    /unauthorized|forbidden|admin access required|only admin|jwt expired|invalid jwt/i.test(msg)
  ) {
    return {
      isAuthOrForbidden: true,
      message: msg || 'Unauthorized: administrator role is required for this action.',
    };
  }

  return { isAuthOrForbidden: false };
};

const isBusinessValidationGatewayError = (
  error: unknown,
  gatewayData?: Record<string, unknown> | null
): { isValidationError: boolean; message?: string } => {
  const errObj = error as { message?: string; context?: { status?: number } } | null;
  const status = errObj?.context?.status;
  const msg = String(gatewayData?.error || errObj?.message || '');

  if (
    (status === 400 || status === 404 || status === 409) &&
    !/unknown[_ ]action/i.test(msg)
  ) {
    return { isValidationError: true, message: msg };
  }

  if (/off-duty|inactive|cannot assign|completed|cancelled|not found/i.test(msg)) {
    return { isValidationError: true, message: msg };
  }

  return { isValidationError: false };
};

const allowDirectAdminFallback = (): boolean =>
  import.meta.env.VITE_ALLOW_DIRECT_ADMIN_FALLBACK === 'true';

export const isAdminBrowserTaskCreateEnabled = (): boolean =>
  import.meta.env.VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE === 'true';

export const isDbAuditAndNotesEnabled = (): boolean =>
  import.meta.env.VITE_ENABLE_DB_AUDIT_NOTES === 'true';

export const isExtendedGatewayActionsEnabled = (): boolean =>
  import.meta.env.VITE_ENABLE_EXTENDED_GATEWAY_ACTIONS === 'true';

export const taskService = {
  /**
   * Fetch tasks from Supabase
   * - If employeeId provided, filters only tasks assigned to that employee
   * - If admin, views all tasks
   * - Safely falls back if guest_requests join is restricted by RLS
   */
  async getTasks(options?: {
    employeeId?: string;
    status?: TaskStatus;
    departmentId?: string;
  }): Promise<{ data: TaskItem[]; error?: string; sessionExpired?: boolean }> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        data: [],
        error: 'Supabase credentials missing. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      };
    }

    try {
      let query = supabase
        .from('tasks')
        .select(TASK_SELECT_WITH_GUEST_REQUESTS)
        .not('title', 'ilike', '[TEST]%')
        .order('created_at', { ascending: false });

      if (options?.employeeId) {
        query = query.eq('assigned_employee_id', options.employeeId);
      }
      if (options?.status) {
        query = query.eq('status', options.status);
      }
      if (options?.departmentId) {
        query = query.eq('department_id', options.departmentId);
      }

      const { data, error } = await query;

      if (error) {
        if (isStaleAuthErrorMessage(error.message)) {
          return { data: [], error: 'Session expired. Please sign in again.', sessionExpired: true };
        }
        if (error.message.includes('guest_requests') || error.code === '42501') {
          return await this.getTasksWithoutGuestRequests(options);
        }
        return { data: [], error: error.message };
      }

      const mapped: TaskItem[] = (data || [])
        .filter((row: any) => !isMockTestText(row.title))
        .map((row: any) => this.mapTaskRow(row));
      return { data: mapped };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        data: [],
        error: errorMsg,
        sessionExpired: isStaleAuthErrorMessage(errorMsg),
      };
    }
  },

  /**
   * Server-side paginated task query using Supabase `.range(from, to)` + `{ count: 'exact' }`.
   * Ensures filters, totals, sorting, and pagination operate on the exact same dataset.
   */
  async getTasksPage(params: {
    employeeId?: string;
    status?: string;
    priority?: string;
    departmentId?: string;
    overdueOnly?: boolean;
    search?: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedTasksResult> {
    const safePage = Math.max(1, params.page || 1);
    const safePageSize = Math.max(1, Math.min(100, params.pageSize || 10));
    const from = (safePage - 1) * safePageSize;
    const to = from + safePageSize - 1;

    if (!isSupabaseConfigured || !supabase) {
      return {
        data: [],
        totalCount: 0,
        page: safePage,
        pageSize: safePageSize,
        error: 'Supabase credentials missing.',
      };
    }

    const buildFilteredQuery = (selectClause: string) => {
      let q = supabase!
        .from('tasks')
        .select(selectClause, { count: 'exact' })
        .not('title', 'ilike', '[TEST]%');

      if (params.employeeId) {
        q = q.eq('assigned_employee_id', params.employeeId);
      }
      if (params.status && params.status !== 'ALL') {
        q = q.eq('status', params.status);
      }
      if (params.priority && params.priority !== 'ALL') {
        q = q.eq('priority', params.priority);
      }
      if (params.departmentId && params.departmentId !== 'ALL') {
        q = q.eq('department_id', params.departmentId);
      }
      if (params.overdueOnly) {
        q = q
          .not('due_at', 'is', null)
          .lte('due_at', new Date().toISOString())
          .in('status', ['pending', 'assigned', 'in_progress']);
      }
      if (params.search && params.search.trim()) {
        const escaped = params.search.trim().replace(/[%_,]/g, '');
        if (escaped) {
          q = q.or(`title.ilike.%${escaped}%,description.ilike.%${escaped}%`);
        }
      }

      return q.order('created_at', { ascending: false }).range(from, to);
    };

    try {
      let { data, count, error } = await buildFilteredQuery(TASK_SELECT_WITH_GUEST_REQUESTS);

      if (error && (error.message.includes('guest_requests') || error.code === '42501')) {
        const fallbackRes = await buildFilteredQuery(TASK_SELECT_WITHOUT_GUEST_REQUESTS);
        data = fallbackRes.data;
        count = fallbackRes.count;
        error = fallbackRes.error;
      }

      if (error) {
        return {
          data: [],
          totalCount: 0,
          page: safePage,
          pageSize: safePageSize,
          error: error.message,
        };
      }

      const mapped = (data || [])
        .filter((row: any) => !isMockTestText(row.title))
        .map((row: any) => this.mapTaskRow(row));

      return {
        data: mapped,
        totalCount: typeof count === 'number' ? count : mapped.length,
        page: safePage,
        pageSize: safePageSize,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        data: [],
        totalCount: 0,
        page: safePage,
        pageSize: safePageSize,
        error: errorMsg,
      };
    }
  },

  /**
   * Fetch a single task by ID (respecting RLS). Returns `data: null` if deleted or inaccessible.
   */
  async getTaskById(taskId: string): Promise<{ data: TaskItem | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase || !taskId) {
      return { data: null, error: 'Supabase not configured' };
    }

    try {
      const primary = await supabase
        .from('tasks')
        .select(TASK_SELECT_WITH_GUEST_REQUESTS)
        .eq('id', taskId)
        .maybeSingle();

      let rowData: Record<string, any> | null = primary.data as Record<string, any> | null;
      let queryError = primary.error;

      if (queryError && (queryError.message.includes('guest_requests') || queryError.code === '42501')) {
        const fallback = await supabase
          .from('tasks')
          .select(TASK_SELECT_WITHOUT_GUEST_REQUESTS)
          .eq('id', taskId)
          .maybeSingle();
        rowData = fallback.data as Record<string, any> | null;
        queryError = fallback.error;
      }

      if (queryError) {
        return { data: null, error: queryError.message };
      }
      if (!rowData) {
        return { data: null };
      }

      return { data: this.mapTaskRow(rowData) };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: null, error: errorMsg };
    }
  },

  /**
   * Safe fallback query omitting guest_requests join if RLS policy forbids it
   */
  async getTasksWithoutGuestRequests(options?: {
    employeeId?: string;
    status?: TaskStatus;
    departmentId?: string;
  }): Promise<{ data: TaskItem[]; error?: string }> {
    if (!supabase) return { data: [], error: 'Supabase not initialized' };

    try {
      let query = supabase
        .from('tasks')
        .select(TASK_SELECT_WITHOUT_GUEST_REQUESTS)
        .not('title', 'ilike', '[TEST]%')
        .order('created_at', { ascending: false });

      if (options?.employeeId) {
        query = query.eq('assigned_employee_id', options.employeeId);
      }
      if (options?.status) {
        query = query.eq('status', options.status);
      }
      if (options?.departmentId) {
        query = query.eq('department_id', options.departmentId);
      }

      const { data, error } = await query;
      if (error) return { data: [], error: error.message };

      const mapped: TaskItem[] = (data || [])
        .filter((row: any) => !isMockTestText(row.title))
        .map((row: any) => this.mapTaskRow(row));
      return { data: mapped };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Maps a raw Supabase row into `TaskItem`.
   * Never fabricates a fallback `dueAt` timestamp when `due_at` is NULL!
   */
  mapTaskRow(row: RawTaskRow | Record<string, any>): TaskItem {
    const typedRow = row as RawTaskRow;
    const status = (typedRow.status || 'pending').toLowerCase() as TaskStatus;
    const priority = (typedRow.priority || 'normal').toLowerCase() as TaskPriority;
    const employeeProfile = typedRow.employees?.profiles;
    const fallbackCreatedIso = new Date().toISOString();
    const id = String(typedRow.id || '');
    const title = String(typedRow.title || '');
    const titleRoomMatch = title.match(/Room\s+#?(\d+)/i);
    const roomNumber =
      typedRow.guest_requests?.rooms?.room_number ||
      (titleRoomMatch ? titleRoomMatch[1] : undefined);

    const dueAt: string | null = typedRow.due_at ? String(typedRow.due_at) : null;
    const isOverdue = isTaskOverdueOpen(dueAt, status);
    const empActive = typedRow.employees?.is_active ?? true;

    return {
      id,
      taskNumber: `TSK-${id.substring(0, 8).toUpperCase()}`,
      title,
      description: typedRow.description || '',
      status,
      priority,
      departmentId: String(typedRow.department_id || ''),
      departmentName: typedRow.departments?.name || 'General Operations',
      assignedEmployeeId: typedRow.assigned_employee_id ?? null,
      guestRequestId: typedRow.request_id ?? null,
      guestRequestStatus: typedRow.guest_requests?.status || undefined,
      roomNumber: roomNumber || undefined,
      sourceModule: typedRow.request_id ? 'M2: Guest Request (AI Classified)' : 'Hotel Operations',
      aiSummary: typedRow.guest_requests?.ai_summary || undefined,
      requestCategory: typedRow.guest_requests?.category || undefined,
      sentiment: typedRow.guest_requests?.sentiment || undefined,
      createdAt: typedRow.created_at || fallbackCreatedIso,
      dueAt,
      completedAt: typedRow.completed_at ?? null,
      isOverdue,
      assignedTo: typedRow.employees
        ? {
            id: typedRow.employees.id,
            profileId: employeeProfile?.id || '',
            name: employeeProfile?.full_name || 'Staff Member',
            role: typedRow.employees.job_title || 'Employee',
            departmentId: String(typedRow.department_id || ''),
            departmentName: typedRow.departments?.name || undefined,
            isActive: empActive,
            isOnDuty: empActive,
            phone: employeeProfile?.phone || undefined,
          }
        : undefined,
    };
  },

  /**
   * Fetch exact database-backed Sidebar badge counts scoped to role:
   * - Open statuses: `pending`, `assigned`, `in_progress`
   * - Employee: `openTasksCount` = open tasks assigned to `employeeId`; `unassignedTasksCount` = 0
   * - Admin: `openTasksCount` = all open tasks; `unassignedTasksCount` = open tasks with `assigned_employee_id IS NULL`
   */
  async getSidebarCounts(options: {
    isAdmin: boolean;
    employeeId?: string;
    profileId: string;
  }): Promise<{ data: SidebarCounts; error?: string }> {
    const empty: SidebarCounts = {
      openTasksCount: 0,
      unassignedTasksCount: 0,
      unreadNotificationsCount: 0,
    };

    if (!isSupabaseConfigured || !supabase) {
      return { data: empty, error: 'Supabase credentials missing' };
    }

    try {
      let openQuery = supabase
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .in('status', ['pending', 'assigned', 'in_progress'])
        .not('title', 'ilike', '[TEST]%');

      if (!options.isAdmin) {
        if (!options.employeeId) {
          openQuery = openQuery.eq('id', '00000000-0000-0000-0000-000000000000');
        } else {
          openQuery = openQuery.eq('assigned_employee_id', options.employeeId);
        }
      }

      const unreadQuery = supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', options.profileId)
        .eq('is_read', false)
        .not('title', 'ilike', '%[TEST]%');

      const unassignedPromise = options.isAdmin
        ? supabase
            .from('tasks')
            .select('id', { count: 'exact', head: true })
            .is('assigned_employee_id', null)
            .in('status', ['pending', 'assigned', 'in_progress'])
            .not('title', 'ilike', '[TEST]%')
        : Promise.resolve({ count: 0, error: null });

      const [openRes, unassignedRes, unreadRes] = await Promise.all([
        openQuery,
        unassignedPromise,
        unreadQuery,
      ]);

      return {
        data: {
          openTasksCount: openRes.count ?? 0,
          unassignedTasksCount: unassignedRes.count ?? 0,
          unreadNotificationsCount: unreadRes.count ?? 0,
        },
        error: openRes.error?.message || unassignedRes.error?.message || unreadRes.error?.message,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: empty, error: errorMsg };
    }
  },

  /**
   * Compute real stats directly from tasks in Supabase
   */
  async getDashboardStats(employeeId?: string): Promise<{ data: DashboardStats; error?: string }> {
    const fallback: DashboardStats = {
      total: 0,
      pending: 0,
      assigned: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
      overdue: 0,
    };

    if (!isSupabaseConfigured || !supabase) {
      return { data: fallback, error: 'Supabase credentials missing' };
    }

    try {
      let query = supabase
        .from('tasks')
        .select('id, title, status, due_at')
        .not('title', 'ilike', '[TEST]%');
      if (employeeId) {
        query = query.eq('assigned_employee_id', employeeId);
      }

      const { data, error } = await query;
      if (error) return { data: fallback, error: error.message };

      const filteredRows = (data || []).filter((t: any) => !isMockTestText(t.title));
      const now = Date.now();
      const stats: DashboardStats = {
        total: filteredRows.length,
        pending: 0,
        assigned: 0,
        inProgress: 0,
        completed: 0,
        cancelled: 0,
        overdue: 0,
      };

      filteredRows.forEach((t: any) => {
        const st = String(t.status || '').toLowerCase() as TaskStatus;
        if (st === 'pending') stats.pending++;
        else if (st === 'assigned') stats.assigned++;
        else if (st === 'in_progress') stats.inProgress++;
        else if (st === 'completed') stats.completed++;
        else if (st === 'cancelled') stats.cancelled++;

        if (isTaskOverdueOpen(t.due_at, st, now)) {
          stats.overdue++;
        }
      });

      return { data: stats };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: fallback, error: errorMsg };
    }
  },

  /**
   * Update task status (Allowed for assigned employee or admin: updates status and completed_at).
   * Validates transition rules when `options.currentStatus` is supplied and stamps/clears `completed_at`.
   */
  async updateStatus(
    taskId: string,
    newStatus: TaskStatus,
    options?: {
      currentStatus?: TaskStatus;
      isAdmin?: boolean;
      hasAssignee?: boolean;
    }
  ): Promise<{ success: boolean; completedAt?: string | null; error?: string; sessionExpired?: boolean }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase is not configured' };
    }

    if (options?.currentStatus) {
      const allowed = isValidStatusTransition(options.currentStatus, newStatus, {
        isAdmin: Boolean(options.isAdmin),
        hasAssignee: options.hasAssignee ?? true,
      });
      if (!allowed) {
        return {
          success: false,
          error: `Invalid status transition from '${options.currentStatus}' to '${newStatus}'.`,
        };
      }
    }

    try {
      const completedAt = computeCompletedAtForTransition(newStatus);
      const updatePayload: Record<string, any> = {
        status: newStatus,
        completed_at: completedAt,
      };

      const { data, error } = await supabase
        .from('tasks')
        .update(updatePayload)
        .eq('id', taskId)
        .select('id, status, completed_at')
        .maybeSingle();

      if (error) {
        if (isStaleAuthErrorMessage(error.message)) {
          return {
            success: false,
            error: 'Your session expired. Please sign in again.',
            sessionExpired: true,
          };
        }
        return { success: false, error: error.message };
      }

      if (!data) {
        return {
          success: false,
          error: 'Update rejected by authorization policy or task no longer exists.',
        };
      }

      return { success: true, completedAt: data.completed_at ?? completedAt };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: errorMsg,
        sessionExpired: isStaleAuthErrorMessage(errorMsg),
      };
    }
  },

  /**
   * Get unassigned open tasks (`assigned_employee_id IS NULL` and status in `pending`/`assigned`/`in_progress`).
   */
  async getUnassignedTasks(): Promise<{ data: TaskItem[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const { data, error } = await supabase
        .from('tasks')
        .select(TASK_SELECT_WITH_GUEST_REQUESTS)
        .is('assigned_employee_id', null)
        .in('status', ['pending', 'assigned', 'in_progress'])
        .not('title', 'ilike', '[TEST]%')
        .order('created_at', { ascending: false });

      if (error) {
        if (error.message.includes('guest_requests') || error.code === '42501') {
          return await this.getUnassignedTasksWithoutRequests();
        }
        return { data: [], error: error.message };
      }

      const mapped: TaskItem[] = (data || [])
        .filter((row: any) => !isMockTestText(row.title))
        .map((row: any) => this.mapTaskRow(row));
      return { data: mapped };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  async getUnassignedTasksWithoutRequests(): Promise<{ data: TaskItem[]; error?: string }> {
    if (!supabase) return { data: [], error: 'Supabase not initialized' };

    try {
      const { data, error } = await supabase
        .from('tasks')
        .select(TASK_SELECT_WITHOUT_GUEST_REQUESTS)
        .is('assigned_employee_id', null)
        .in('status', ['pending', 'assigned', 'in_progress'])
        .not('title', 'ilike', '[TEST]%')
        .order('created_at', { ascending: false });

      if (error) return { data: [], error: error.message };

      const mapped: TaskItem[] = (data || [])
        .filter((row: any) => !isMockTestText(row.title))
        .map((row: any) => this.mapTaskRow(row));
      return { data: mapped };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Fetch Module 4 shifts around the current operational window ([-24h, +48h]).
   * Gracefully returns empty array if no shifts are scheduled.
   */
  async getShifts(): Promise<{ data: ShiftRecord[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const minEndIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const maxStartIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

      const { data, error } = await supabase
        .from('shifts')
        .select('id, employee_id, start_time, end_time, notes, created_at')
        .gte('end_time', minEndIso)
        .lte('start_time', maxStartIso)
        .order('start_time', { ascending: true });

      if (error) {
        if (isMissingRelationError(error)) {
          return { data: [] };
        }
        return { data: [], error: error.message };
      }

      const mapped: ShiftRecord[] = (data || []).map((row: any) => ({
        id: String(row.id),
        employeeId: String(row.employee_id),
        startTime: String(row.start_time),
        endTime: String(row.end_time),
        notes: row.notes ?? null,
        createdAt: row.created_at ?? undefined,
      }));

      return { data: mapped };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Get active employee workloads with priority-weighted workload score (`urgent=3, high=2, normal/low=1`)
   * and Module 4 shift evaluation (`on_shift` | `off_shift` | `unscheduled`).
   */
  async getEmployeeWorkloads(shiftsOverride?: ShiftRecord[]): Promise<{
    data: Array<{
      employee: StaffMember;
      activeTasksCount: number;
      workloadScore: number;
    }>;
    error?: string;
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const [empRes, tasksRes, shiftsRes] = await Promise.all([
        supabase
          .from('employees')
          .select(`
            id,
            profile_id,
            department_id,
            job_title,
            is_active,
            departments:department_id (
              id,
              name
            ),
            profiles:profile_id (
              id,
              full_name,
              phone,
              role
            )
          `)
          .eq('is_active', true),
        supabase
          .from('tasks')
          .select('assigned_employee_id, priority, status, title')
          .in('status', ['assigned', 'in_progress'])
          .not('assigned_employee_id', 'is', null)
          .not('title', 'ilike', '[TEST]%'),
        shiftsOverride ? Promise.resolve({ data: shiftsOverride }) : this.getShifts(),
      ]);

      if (empRes.error) return { data: [], error: empRes.error.message };
      if (tasksRes.error) return { data: [], error: tasksRes.error.message };

      const shifts = shiftsRes.data || [];

      const activeEmployees: StaffMember[] = (empRes.data || [])
        .filter((e: any) => !isMockTestText(e.profiles?.full_name) && !isMockTestText(e.job_title))
        .map((e: any) => {
          const prof = e.profiles as any;
          const dept = e.departments as any;
          return {
            id: e.id,
            profileId: e.profile_id,
            name: prof?.full_name || 'Staff Member',
            role: e.job_title || 'Employee',
            departmentId: e.department_id,
            departmentName: dept?.name || 'Department',
            isActive: e.is_active ?? true,
            isOnDuty: e.is_active ?? true,
            phone: prof?.phone,
          };
        });

      const activeTaskRefs = (tasksRes.data || [])
        .filter((t: any) => !isMockTestText(t.title))
        .map((t: any) => ({
          assignedEmployeeId: t.assigned_employee_id as string,
          status: (t.status || 'assigned') as TaskStatus,
          priority: (t.priority || 'normal') as TaskPriority,
        }));

      const workloads = computeEmployeeWorkloadsAndShifts(activeEmployees, activeTaskRefs, shifts);
      return { data: workloads };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Assign task via workflow-gateway Edge Function (Admin-only).
   * - Never bypasses `401`/`403` or business validation errors.
   * - Direct Admin RLS fallback is disabled by default unless `VITE_ALLOW_DIRECT_ADMIN_FALLBACK=true`.
   */
  async assignTaskViaGateway(
    taskId: string,
    employeeId: string,
    callerRole: 'admin' | 'employee' | 'guest' | null = 'admin'
  ): Promise<{ success: boolean; isPendingIntegration?: boolean; error?: string }> {
    if (callerRole !== 'admin') {
      return {
        success: false,
        error: 'Forbidden: Only administrators can assign tasks.',
      };
    }

    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        isPendingIntegration: true,
        error: 'workflow-gateway is pending deployment and environment setup.',
      };
    }

    try {
      const { data: gatewayData, error } = await supabase.functions.invoke('workflow-gateway', {
        body: {
          action: 'assign_task',
          payload: { task_id: taskId, employee_id: employeeId },
        },
      });

      if (!error && gatewayData?.success) {
        return { success: true };
      }

      // Never bypass 401/403 authorization or explicit business validation failures
      const authCheck = isAuthOrForbiddenGatewayError(error, gatewayData);
      if (authCheck.isAuthOrForbidden) {
        return { success: false, error: authCheck.message };
      }

      const validationCheck = isBusinessValidationGatewayError(error, gatewayData);
      if (validationCheck.isValidationError) {
        return { success: false, error: validationCheck.message };
      }

      if (!allowDirectAdminFallback()) {
        return {
          success: false,
          isPendingIntegration: true,
          error:
            gatewayData?.error ||
            error?.message ||
            'workflow-gateway is currently unreachable. Direct browser fallback is disabled by contract.',
        };
      }

      // Optional explicit dev-only admin fallback (enforces active employee + non-terminal task)
      const { data: empRow, error: empErr } = await supabase
        .from('employees')
        .select('id, profile_id, is_active')
        .eq('id', employeeId)
        .maybeSingle();

      if (empErr || !empRow) {
        return { success: false, error: empErr?.message || 'Target employee not found.' };
      }
      if (!empRow.is_active) {
        return { success: false, error: 'Cannot assign tasks to an off-duty employee.' };
      }

      const { data: directTask, error: directErr } = await supabase
        .from('tasks')
        .update({
          assigned_employee_id: employeeId,
          status: 'assigned',
        })
        .eq('id', taskId)
        .in('status', ['pending', 'assigned', 'in_progress'])
        .select('id, title')
        .maybeSingle();

      if (directErr || !directTask) {
        return {
          success: false,
          error: directErr?.message || 'Assignment rejected by database policy or task is closed.',
        };
      }

      if (empRow.profile_id) {
        await supabase.from('notifications').insert({
          profile_id: empRow.profile_id,
          title: 'New Task Assigned',
          message: `You have been assigned task: ${directTask.title || taskId} (Ref: ${taskId})`,
          is_read: false,
        });
      }

      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: `Task assignment failed: ${errorMsg}`,
      };
    }
  },

  /**
   * Manual Admin Reassignment (`reassign_task` via `workflow-gateway`).
   * Records previous assignee, new assignee, actor, timestamp, and optional reason,
   * and notifies affected staff.
   */
  async reassignTaskViaGateway(params: {
    taskId: string;
    employeeId: string;
    reason?: string;
    callerRole: 'admin' | 'employee' | 'guest' | null;
    previousEmployeeId?: string | null;
    actorProfileId?: string;
  }): Promise<{ success: boolean; isPendingIntegration?: boolean; error?: string }> {
    const { taskId, employeeId, reason, callerRole } = params;

    if (callerRole !== 'admin') {
      return {
        success: false,
        error: 'Forbidden: Only administrators can reassign tasks.',
      };
    }

    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        isPendingIntegration: true,
        error: 'workflow-gateway is not configured.',
      };
    }

    try {
      if (params.previousEmployeeId !== undefined) {
        const current = await this.getTaskById(taskId);
        if (current.data) {
          if (!isOpenTaskStatus(current.data.status)) {
            return {
              success: false,
              error: 'Cannot reassign a completed or cancelled task.',
            };
          }
          if ((current.data.assignedEmployeeId ?? null) !== (params.previousEmployeeId ?? null)) {
            return {
              success: false,
              error: 'Task assignment changed concurrently. Please refresh and try again.',
            };
          }
        }
      }

      if (!isExtendedGatewayActionsEnabled()) {
        return await this.assignTaskViaGateway(taskId, employeeId, callerRole);
      }

      const { data: gatewayData, error } = await supabase.functions.invoke('workflow-gateway', {
        body: {
          action: 'reassign_task',
          payload: {
            task_id: taskId,
            employee_id: employeeId,
            reason: reason?.trim() || undefined,
            ...(params.previousEmployeeId !== undefined
              ? { expected_previous_employee_id: params.previousEmployeeId }
              : {}),
          },
        },
      });

      if (!error && gatewayData?.success) {
        return { success: true };
      }

      const authCheck = isAuthOrForbiddenGatewayError(error, gatewayData);
      if (authCheck.isAuthOrForbidden) {
        return { success: false, error: authCheck.message };
      }

      const errText = await extractGatewayErrorMessage(error, gatewayData);
      const validationCheck = isBusinessValidationGatewayError(error, { error: errText });
      if (validationCheck.isValidationError) {
        return { success: false, error: validationCheck.message };
      }

      // Compatibility path if live workflow-gateway is running v27 (`assign_task` deployed, `reassign_task` awaiting deploy)
      if (/unknown[_ ]action/i.test(errText)) {
        const compat = await this.assignTaskViaGateway(taskId, employeeId, callerRole);
        if (!compat.success) return compat;
        return { success: true };
      }

      return {
        success: false,
        isPendingIntegration: true,
        error: errText || 'workflow-gateway reassignment endpoint is unavailable.',
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  },

  /**
   * Bulk Shift-Aware Auto-Assign Pending Tasks (Admin-only).
   * Safe to retry, skips concurrently assigned tasks, never silently assigns off-duty staff,
   * and honestly reports per-task partial failures.
   */
  async autoAssignPendingTasks(params: {
    taskIds?: string[];
    callerRole: 'admin' | 'employee' | 'guest' | null;
    onProgress?: (completed: number, total: number) => void;
  }): Promise<BulkAssignResponse> {
    const emptySummary = {
      total: 0,
      assigned: 0,
      skippedConcurrent: 0,
      noEligibleStaff: 0,
      failed: 0,
    };

    if (params.callerRole !== 'admin') {
      return {
        success: false,
        error: 'Forbidden: Only administrators can run bulk auto-assignment.',
        summary: emptySummary,
        results: [],
      };
    }

    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        isPendingIntegration: true,
        error: 'Supabase / workflow-gateway is not configured.',
        summary: emptySummary,
        results: [],
      };
    }

    try {
      if (isExtendedGatewayActionsEnabled()) {
        const { data: gatewayData, error } = await supabase.functions.invoke('workflow-gateway', {
          body: {
            action: 'auto_assign_pending',
            payload: {
              task_ids: params.taskIds && params.taskIds.length > 0 ? params.taskIds : undefined,
            },
          },
        });

        if (!error && gatewayData && Array.isArray(gatewayData.results)) {
          const mappedResults: BulkAssignItemResult[] = gatewayData.results.map((r: any) => ({
            taskId: String(r.task_id || r.taskId || ''),
            title: String(r.title || ''),
            outcome: r.outcome,
            assignedEmployeeId: r.assigned_employee_id || r.assignedEmployeeId,
            assignedEmployeeName: r.assigned_employee_name || r.assignedEmployeeName,
            onShift: Boolean(r.on_shift ?? r.onShift),
            error: r.error,
          }));
          const s = gatewayData.summary || {};
          return {
            success: Boolean(gatewayData.success),
            partial: Boolean(gatewayData.partial),
            summary: {
              total: Number(s.total ?? mappedResults.length),
              assigned: Number(s.assigned ?? 0),
              skippedConcurrent: Number(s.skipped_concurrent ?? s.skippedConcurrent ?? 0),
              noEligibleStaff: Number(s.no_eligible_staff ?? s.noEligibleStaff ?? 0),
              failed: Number(s.failed ?? 0),
            },
            results: mappedResults,
          };
        }

        const authCheck = isAuthOrForbiddenGatewayError(error, gatewayData);
        if (authCheck.isAuthOrForbidden) {
          return {
            success: false,
            error: authCheck.message,
            summary: emptySummary,
            results: [],
          };
        }

        const errText = await extractGatewayErrorMessage(error, gatewayData);
        if (!/unknown[_ ]action/i.test(errText)) {
          return {
            success: false,
            isPendingIntegration: true,
            error: errText || 'workflow-gateway bulk assignment is unavailable.',
            summary: emptySummary,
            results: [],
          };
        }
      }

      const [pendingRes, shiftsRes] = await Promise.all([
        this.getUnassignedTasks(),
        this.getShifts(),
      ]);
      const workloadsRes = await this.getEmployeeWorkloads(shiftsRes.data);

      const candidatesTasks = pendingRes.data.filter(
        (t) =>
          t.status === 'pending' &&
          (!params.taskIds || params.taskIds.length === 0 || params.taskIds.includes(t.id))
      );

      let runningWorkloads = [...workloadsRes.data];
      const results: BulkAssignItemResult[] = [];
      let assigned = 0;
      let skippedConcurrent = 0;
      let noEligibleStaff = 0;
      let failed = 0;

      for (let idx = 0; idx < candidatesTasks.length; idx++) {
        const task = candidatesTasks[idx];
        params.onProgress?.(idx, candidatesTasks.length);

        // Concurrency check before invoking gateway `assign_task`
        const fresh = await this.getTaskById(task.id);
        if (!fresh.data || fresh.data.assignedEmployeeId || fresh.data.status !== 'pending') {
          skippedConcurrent += 1;
          results.push({
            taskId: task.id,
            title: task.title,
            outcome: 'skipped_concurrent',
          });
          continue;
        }

        const pool = rankCandidatesForDepartment(
          runningWorkloads,
          shiftsRes.data,
          task.departmentId
        );
        const chosen = pool.recommendedCandidate;

        if (!chosen) {
          noEligibleStaff += 1;
          results.push({
            taskId: task.id,
            title: task.title,
            outcome: 'no_eligible_staff',
            error: pool.policyNotice.messageEn,
          });
          continue;
        }

        const assignRes = await this.assignTaskViaGateway(task.id, chosen.employee.id, 'admin');
        if (assignRes.success) {
          assigned += 1;
          results.push({
            taskId: task.id,
            title: task.title,
            outcome: 'assigned',
            assignedEmployeeId: chosen.employee.id,
            assignedEmployeeName: chosen.employee.name,
            onShift: chosen.shiftStatus === 'on_shift',
          });

          // Increment in-memory workload so subsequent tasks balance across department staff
          const wWeight =
            task.priority === 'urgent' ? 3 : task.priority === 'high' ? 2 : 1;
          runningWorkloads = runningWorkloads.map((w) =>
            w.employee.id === chosen.employee.id
              ? {
                  ...w,
                  activeTasksCount: w.activeTasksCount + 1,
                  workloadScore: w.workloadScore + wWeight,
                }
              : w
          );
        } else {
          failed += 1;
          results.push({
            taskId: task.id,
            title: task.title,
            outcome: 'failed',
            error: assignRes.error || 'Gateway assignment failed',
          });
        }
      }

      params.onProgress?.(candidatesTasks.length, candidatesTasks.length);

      return {
        success: failed === 0,
        partial: assigned > 0 && (failed > 0 || noEligibleStaff > 0),
        summary: {
          total: candidatesTasks.length,
          assigned,
          skippedConcurrent,
          noEligibleStaff,
          failed,
        },
        results,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: errorMsg,
        summary: emptySummary,
        results: [],
      };
    }
  },

  /**
   * Optional Admin manual task creation (disabled by default per Shared Contract unless
   * `VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE=true`).
   */
  async createTask(
    payload: {
      title: string;
      description?: string;
      departmentId: string;
      priority: TaskPriority;
    },
    callerRole: 'admin' | 'employee' | 'guest' | null
  ): Promise<{ success: boolean; task?: TaskItem; error?: string }> {
    if (callerRole !== 'admin') {
      return { success: false, error: 'Forbidden: Only administrators can create tasks.' };
    }
    if (!isAdminBrowserTaskCreateEnabled()) {
      return {
        success: false,
        error:
          'Browser task creation is disabled per team contract (tasks originate from Module 2 guest_requests automation).',
      };
    }
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase is not configured' };
    }

    const offsetMs =
      payload.priority === 'urgent'
        ? 3_600_000
        : payload.priority === 'high'
        ? 4 * 3_600_000
        : payload.priority === 'normal'
        ? 24 * 3_600_000
        : 48 * 3_600_000;

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        title: payload.title.trim(),
        description: payload.description?.trim() || null,
        department_id: payload.departmentId,
        priority: payload.priority,
        status: 'pending',
        due_at: new Date(Date.now() + offsetMs).toISOString(),
      })
      .select(TASK_SELECT_WITHOUT_GUEST_REQUESTS)
      .maybeSingle();

    if (error || !data) {
      return { success: false, error: error?.message || 'Task insert failed' };
    }

    return { success: true, task: this.mapTaskRow(data as unknown as RawTaskRow) };
  },

  /**
   * Fetch departments list with active staff, on-shift staff, and open tasks counts
   */
  async getDepartments(shiftsOverride?: ShiftRecord[]): Promise<{
    data: Department[];
    error?: string;
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const [deptsRes, empRes, taskRes, shiftsRes] = await Promise.all([
        supabase.from('departments').select('id, name, description').order('name'),
        supabase.from('employees').select('id, department_id, is_active, job_title').eq('is_active', true),
        supabase
          .from('tasks')
          .select('department_id, title')
          .in('status', ['pending', 'assigned', 'in_progress'])
          .not('title', 'ilike', '[TEST]%'),
        shiftsOverride ? Promise.resolve({ data: shiftsOverride }) : this.getShifts(),
      ]);

      if (deptsRes.error) return { data: [], error: deptsRes.error.message };
      const shifts = shiftsRes.data || [];

      const empCountMap: Record<string, number> = {};
      const onShiftMap: Record<string, number> = {};

      (empRes.data || [])
        .filter((e: any) => !isMockTestText(e.job_title))
        .forEach((e: any) => {
          if (!e.department_id) return;
          empCountMap[e.department_id] = (empCountMap[e.department_id] || 0) + 1;
          const shiftEval = evaluateEmployeeShift(String(e.id), shifts);
          if (shiftEval.status === 'on_shift') {
            onShiftMap[e.department_id] = (onShiftMap[e.department_id] || 0) + 1;
          }
        });

      const taskCountMap: Record<string, number> = {};
      (taskRes.data || [])
        .filter((t: any) => !isMockTestText(t.title))
        .forEach((t: any) => {
          if (t.department_id) {
            taskCountMap[t.department_id] = (taskCountMap[t.department_id] || 0) + 1;
          }
        });

      const mappedDepts: Department[] = (deptsRes.data || []).map((d: any) => ({
        id: d.id,
        name: d.name,
        description: d.description || '',
        code: d.name.substring(0, 3).toUpperCase(),
        staffCount: empCountMap[d.id] || 0,
        onShiftCount: onShiftMap[d.id] || 0,
        openTasksCount: taskCountMap[d.id] || 0,
      }));

      return { data: mappedDepts };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Fetch employees belonging to departments, enriched with Module 4 shift windows
   */
  async getEmployees(shiftsOverride?: ShiftRecord[]): Promise<{ data: StaffMember[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const [empRes, shiftsRes] = await Promise.all([
        supabase
          .from('employees')
          .select(`
            id,
            profile_id,
            department_id,
            job_title,
            is_active,
            departments:department_id (
              id,
              name
            ),
            profiles:profile_id (
              id,
              full_name,
              phone,
              role
            )
          `)
          .order('id', { ascending: true }),
        shiftsOverride ? Promise.resolve({ data: shiftsOverride }) : this.getShifts(),
      ]);

      if (empRes.error) return { data: [], error: empRes.error.message };
      const shifts = shiftsRes.data || [];

      const staff: StaffMember[] = (empRes.data || [])
        .filter((e: any) => !isMockTestText(e.profiles?.full_name) && !isMockTestText(e.job_title))
        .map((e: any) => {
          const prof = e.profiles as any;
          const dept = e.departments as any;
          const isActive = e.is_active ?? true;
          const shiftEval = evaluateEmployeeShift(String(e.id), shifts);

          return {
            id: e.id,
            profileId: e.profile_id,
            name: prof?.full_name || 'Colleague',
            role: e.job_title || 'Staff',
            departmentId: e.department_id,
            departmentName: dept?.name || 'Department',
            isActive,
            isOnDuty: isActive,
            shiftStatus: shiftEval.status,
            currentShift: shiftEval.currentShift,
            nextShift: shiftEval.nextShift,
            phone: prof?.phone,
          };
        });

      return { data: staff };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Update employee duty status (`is_active`) — strictly Admin-only per Shared Contract & RLS.
   */
  async updateEmployeeDutyStatus(
    employeeId: string,
    isActive: boolean,
    callerRole: 'admin' | 'employee' | 'guest' | null = 'admin'
  ): Promise<{ success: boolean; error?: string }> {
    if (callerRole !== 'admin') {
      return {
        success: false,
        error: 'Only administrators are permitted to change employee duty status.',
      };
    }

    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase is not configured' };
    }

    try {
      // Primary: sanctioned workflow-gateway `set_employee_status` action
      const { data: gatewayData, error: gwErr } = await supabase.functions.invoke('workflow-gateway', {
        body: {
          action: 'set_employee_status',
          payload: { employee_id: employeeId, is_active: isActive },
        },
      });

      if (!gwErr && gatewayData && !gatewayData.error) {
        return { success: true };
      }

      const authCheck = isAuthOrForbiddenGatewayError(gwErr, gatewayData);
      if (authCheck.isAuthOrForbidden) {
        return { success: false, error: authCheck.message };
      }

      // Admin RLS update (Postgres policy `Admins manage employees` enforces `is_admin()`)
      const { data, error } = await supabase
        .from('employees')
        .update({ is_active: isActive })
        .eq('id', employeeId)
        .select('id, is_active')
        .maybeSingle();

      if (error) {
        return { success: false, error: error.message };
      }

      if (!data) {
        return {
          success: false,
          error: 'Update rejected by database policy or employee record not found.',
        };
      }

      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  },

  /**
   * Fetch durable operational audit trail (`public.task_events`) for a task.
   * Falls back cleanly to baseline task timestamps if migration `20261125000400` is pending deployment.
   */
  async getTaskAuditEvents(
    taskId: string,
    taskFallback?: TaskItem,
    staffLookup?: StaffMember[]
  ): Promise<{
    data: TaskLifecycleEvent[];
    isPersistedTable: boolean;
    error?: string;
  }> {
    const buildBaselineEvents = (): TaskLifecycleEvent[] => {
      if (!taskFallback) return [];
      const baseline: TaskLifecycleEvent[] = [
        {
          id: `baseline-created-${taskFallback.id}`,
          taskId: taskFallback.id,
          eventType: 'created',
          toStatus: 'pending',
          actor: taskFallback.guestRequestId ? 'Module 2 Classification Trigger' : 'Hotel System',
          source: 'system',
          timestamp: taskFallback.createdAt,
        },
      ];
      if (taskFallback.assignedEmployeeId) {
        baseline.push({
          id: `baseline-assigned-${taskFallback.id}`,
          taskId: taskFallback.id,
          eventType: 'assigned',
          toStatus: isOpenTaskStatus(taskFallback.status) ? taskFallback.status : 'assigned',
          newAssigneeId: taskFallback.assignedEmployeeId,
          newAssigneeName: taskFallback.assignedTo?.name || 'Assigned Staff',
          actor: 'Assignment Workflow',
          source: 'workflow-gateway',
          timestamp: taskFallback.createdAt,
        });
      }
      if (taskFallback.status === 'completed' && taskFallback.completedAt) {
        baseline.push({
          id: `baseline-resolved-${taskFallback.id}`,
          taskId: taskFallback.id,
          eventType: 'resolved',
          fromStatus: 'in_progress',
          toStatus: 'completed',
          actor: taskFallback.assignedTo?.name || 'Assigned Staff',
          source: 'ui',
          timestamp: taskFallback.completedAt,
        });
      }
      return baseline;
    };

    if (!isSupabaseConfigured || !supabase || !isDbAuditAndNotesEnabled()) {
      return { data: buildBaselineEvents(), isPersistedTable: false };
    }

    try {
      const { data, error } = await supabase
        .from('task_events')
        .select(`
          id,
          task_id,
          event_type,
          old_status,
          new_status,
          old_assignee_id,
          new_assignee_id,
          actor_profile_id,
          actor_name,
          actor_role,
          source,
          reason,
          metadata,
          created_at,
          actor_profile:actor_profile_id (
            full_name
          )
        `)
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });

      if (error) {
        if (isMissingRelationError(error)) {
          return { data: buildBaselineEvents(), isPersistedTable: false };
        }
        return { data: buildBaselineEvents(), isPersistedTable: false, error: error.message };
      }

      const staffById = new Map<string, string>();
      (staffLookup || []).forEach((s) => staffById.set(s.id, s.name));

      const mapped: TaskLifecycleEvent[] = (data || []).map((row: any) => {
        const actorName =
          row.actor_profile?.full_name ||
          row.actor_name ||
          (row.source === 'n8n'
            ? 'n8n Automation'
            : row.source === 'workflow-gateway'
            ? 'Workflow Gateway (Admin)'
            : row.actor_role === 'admin'
            ? 'Administrator'
            : row.actor_role === 'employee'
            ? 'Staff Member'
            : 'System Trigger');

        return {
          id: String(row.id),
          taskId: String(row.task_id),
          eventType: row.event_type,
          fromStatus: row.old_status,
          toStatus: row.new_status,
          oldAssigneeId: row.old_assignee_id,
          newAssigneeId: row.new_assignee_id,
          oldAssigneeName: row.old_assignee_id ? staffById.get(row.old_assignee_id) : undefined,
          newAssigneeName: row.new_assignee_id ? staffById.get(row.new_assignee_id) : undefined,
          actorProfileId: row.actor_profile_id,
          actor: actorName,
          actorRole: row.actor_role || undefined,
          source: row.source || 'db_trigger',
          reason: row.reason || null,
          timestamp: String(row.created_at),
        };
      });

      return {
        data: mapped.length > 0 ? mapped : buildBaselineEvents(),
        isPersistedTable: true,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: buildBaselineEvents(), isPersistedTable: false, error: errorMsg };
    }
  },

  /**
   * Fetch recent audit events across tasks for Admin Active-Work-Time analytics.
   */
  async getRecentAuditEvents(limit = 300): Promise<{ data: TaskLifecycleEvent[]; isAvailable: boolean }> {
    if (!isSupabaseConfigured || !supabase || !isDbAuditAndNotesEnabled()) {
      return { data: [], isAvailable: false };
    }

    try {
      const { data, error } = await supabase
        .from('task_events')
        .select('id, task_id, event_type, old_status, new_status, actor_name, source, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        return { data: [], isAvailable: !isMissingRelationError(error) };
      }

      return {
        data: (data || []).map((r: any) => ({
          id: String(r.id),
          taskId: String(r.task_id),
          eventType: r.event_type,
          fromStatus: r.old_status,
          toStatus: r.new_status,
          actor: r.actor_name || r.source || 'system',
          source: r.source,
          timestamp: String(r.created_at),
        })),
        isAvailable: true,
      };
    } catch {
      return { data: [], isAvailable: false };
    }
  },

  /**
   * Fetch internal staff notes (`public.task_internal_notes`) for a task.
   * Strictly isolated from guest-facing tables and guest RLS.
   */
  async getTaskInternalNotes(taskId: string): Promise<{
    data: TaskInternalNote[];
    isTableAvailable: boolean;
    error?: string;
  }> {
    if (!isSupabaseConfigured || !supabase || !isDbAuditAndNotesEnabled()) {
      return { data: [], isTableAvailable: false };
    }

    try {
      const { data, error } = await supabase
        .from('task_internal_notes')
        .select(`
          id,
          task_id,
          author_profile_id,
          author_name,
          author_role,
          body,
          created_at
        `)
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });

      if (error) {
        if (isMissingRelationError(error)) {
          return { data: [], isTableAvailable: false };
        }
        return { data: [], isTableAvailable: true, error: error.message };
      }

      const notes: TaskInternalNote[] = (data || []).map((r: any) => ({
        id: String(r.id),
        taskId: String(r.task_id),
        authorProfileId: String(r.author_profile_id),
        authorName: r.author_name || 'Staff Member',
        authorRole: r.author_role === 'admin' ? 'admin' : 'employee',
        body: String(r.body || ''),
        createdAt: String(r.created_at),
      }));

      return { data: notes, isTableAvailable: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], isTableAvailable: false, error: errorMsg };
    }
  },

  /**
   * Append an internal operational note to `public.task_internal_notes`.
   * Guests are strictly blocked; notes are append-only and never synced to `guest_requests`.
   */
  async addTaskInternalNote(params: {
    taskId: string;
    authorProfileId: string;
    authorName: string;
    callerRole: 'admin' | 'employee' | 'guest' | null;
    body: string;
  }): Promise<{ success: boolean; note?: TaskInternalNote; error?: string }> {
    if (params.callerRole !== 'admin' && params.callerRole !== 'employee') {
      return {
        success: false,
        error: 'Forbidden: Only authenticated staff and administrators can post internal notes.',
      };
    }

    const trimmed = params.body.trim();
    if (!trimmed) {
      return { success: false, error: 'Note text cannot be empty.' };
    }
    if (trimmed.length > 2000) {
      return { success: false, error: 'Internal note cannot exceed 2000 characters.' };
    }

    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase is not configured.' };
    }
    if (!isDbAuditAndNotesEnabled()) {
      return {
        success: false,
        error: 'Internal notes require database migration 20261125000400.',
      };
    }

    try {
      const { data, error } = await supabase
        .from('task_internal_notes')
        .insert({
          task_id: params.taskId,
          author_profile_id: params.authorProfileId,
          author_name: params.authorName || 'Staff Member',
          author_role: params.callerRole,
          body: trimmed,
        })
        .select('id, task_id, author_profile_id, author_name, author_role, body, created_at')
        .maybeSingle();

      if (error) {
        if (isMissingRelationError(error)) {
          return {
            success: false,
            error:
              'Database migration 20261125000400 (task_internal_notes) has not been applied to this environment yet.',
          };
        }
        return { success: false, error: error.message };
      }

      if (!data) {
        return {
          success: false,
          error: 'Note rejected by authorization policy (employees can only note their own assigned tasks).',
        };
      }

      return {
        success: true,
        note: {
          id: String(data.id),
          taskId: String(data.task_id),
          authorProfileId: String(data.author_profile_id),
          authorName: params.authorName,
          authorRole: params.callerRole,
          body: String(data.body),
          createdAt: String(data.created_at),
        },
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  },

  /**
   * Fetch current user's notifications
   */
  async getNotifications(profileId: string): Promise<{ data: NotificationItem[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { data: [], error: 'Supabase credentials missing' };
    }

    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, profile_id, title, message, is_read, created_at')
        .eq('profile_id', profileId)
        .not('title', 'ilike', '%[TEST]%')
        .order('created_at', { ascending: false });

      if (error) return { data: [], error: error.message };

      const notifs: NotificationItem[] = (data || [])
        .filter((n: any) => !containsMockTestText(n.title) && !containsMockTestText(n.message))
        .map((n: any) => ({
          id: n.id,
          profileId: n.profile_id,
          title: n.title || '',
          message: n.message || '',
          isRead: Boolean(n.is_read),
          createdAt: n.created_at,
        }));

      return { data: notifs };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { data: [], error: errorMsg };
    }
  },

  /**
   * Mark notification as read (updates ONLY is_read)
   */
  async markNotificationAsRead(notificationId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase credentials missing' };
    }

    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);

      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  },

  /**
   * Mark all unread notifications as read for profile
   */
  async markAllNotificationsAsRead(profileId: string): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase credentials missing' };
    }

    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('profile_id', profileId)
        .eq('is_read', false);

      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  },

  /**
   * Subscribe to real-time changes on tasks table
   */
  subscribeToTasks(callback: (payload?: RealtimeChangePayload) => void): () => void {
    if (!isSupabaseConfigured || !supabase) return () => {};

    const channel = supabase
      .channel('tasks-realtime-feed')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        (payload) => {
          callback(payload as unknown as RealtimeChangePayload);
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  },

  /**
   * Subscribe to real-time changes on notifications table
   */
  subscribeToNotifications(
    profileId: string,
    callback: (payload?: RealtimeChangePayload) => void
  ): () => void {
    if (!isSupabaseConfigured || !supabase) return () => {};

    const channel = supabase
      .channel(`notifications-feed-${profileId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `profile_id=eq.${profileId}`,
        },
        (payload) => {
          callback(payload as unknown as RealtimeChangePayload);
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  },
};

export default taskService;
