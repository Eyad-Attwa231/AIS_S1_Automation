import { supabase } from '../lib/supabase';
import type { RoomStatus } from '../types/database';

export type MetricState = 'available' | 'restricted' | 'error';

export interface DashboardMetric {
  value: number | null;
  state: MetricState;
  error?: string;
}

export interface RecentRecord {
  id: string;
  kind: 'booking' | 'request' | 'task';
  status: string;
  createdAt: string;
  title?: string;
}

export interface DashboardData {
  fetchedAt: Date;
  rooms: { total: DashboardMetric; byStatus: Record<RoomStatus, DashboardMetric> };
  bookings: { total: DashboardMetric; pending: DashboardMetric };
  tasks: { open: DashboardMetric; overdue: DashboardMetric };
  requests: { open: DashboardMetric; new: DashboardMetric };
  feedback: { average: DashboardMetric; count: DashboardMetric };
  employees: { active: DashboardMetric };
  departments: { total: DashboardMetric };
  recentRecords: { state: MetricState; error?: string; items: RecentRecord[] };
}

const roomStatuses: RoomStatus[] = [
  'available', 'occupied', 'dirty', 'cleaning', 'ready', 'maintenance',
];

const restrictedMetric = (): DashboardMetric => ({ value: null, state: 'restricted' });
const failedMetric = (error: string): DashboardMetric => ({ value: null, state: 'error', error });

type CountResponse = { count: number | null; error: { message: string } | null };

async function metricFromCount(query: PromiseLike<CountResponse>): Promise<DashboardMetric> {
  try {
    const { count, error } = await query;
    if (error) return failedMetric(error.message);
    if (count === null) return failedMetric('Exact row count was not returned by Supabase.');
    return { value: count, state: 'available' };
  } catch (error) {
    return failedMetric(error instanceof Error ? error.message : String(error));
  }
}

function restrictedData(): Omit<DashboardData, 'fetchedAt' | 'rooms'> {
  return {
    bookings: { total: restrictedMetric(), pending: restrictedMetric() },
    tasks: { open: restrictedMetric(), overdue: restrictedMetric() },
    requests: { open: restrictedMetric(), new: restrictedMetric() },
    feedback: { average: restrictedMetric(), count: restrictedMetric() },
    employees: { active: restrictedMetric() },
    departments: { total: restrictedMetric() },
    recentRecords: { state: 'restricted', items: [] },
  };
}

async function fetchFeedback(): Promise<DashboardData['feedback']> {
  const countMetric = await metricFromCount(
    supabase.from('feedback').select('id', { count: 'exact', head: true })
  );
  if (countMetric.state !== 'available' || countMetric.value === null) {
    return { average: countMetric, count: countMetric };
  }
  if (countMetric.value === 0) {
    return { average: { value: null, state: 'available' }, count: countMetric };
  }

  const ratings: number[] = [];
  const pageSize = 1000;
  try {
    for (let start = 0; start < countMetric.value; start += pageSize) {
      const { data, error } = await supabase
        .from('feedback')
        .select('rating')
        .range(start, Math.min(start + pageSize - 1, countMetric.value - 1));
      if (error) return { average: failedMetric(error.message), count: countMetric };
      ratings.push(...(data ?? []).map((row) => Number(row.rating)));
    }

    if (
      ratings.length !== countMetric.value
      || ratings.some((rating) => !Number.isFinite(rating) || rating < 1 || rating > 5)
    ) {
      return {
        average: failedMetric('Feedback rows are incomplete or contain ratings outside the documented 1–5 range.'),
        count: countMetric,
      };
    }
    const average = ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
    return {
      average: { value: Math.round(average * 10) / 10, state: 'available' },
      count: countMetric,
    };
  } catch (error) {
    return {
      average: failedMetric(error instanceof Error ? error.message : String(error)),
      count: countMetric,
    };
  }
}

type ActivityResponse = {
  data: Array<{ id: string; status: string; created_at: string; title?: string }> | null;
  error: { message: string } | null;
};

async function fetchRecentRecords(): Promise<DashboardData['recentRecords']> {
  try {
    const [bookings, requests, tasks] = await Promise.all([
      supabase.from('bookings').select('id,status,created_at').order('created_at', { ascending: false }).limit(5),
      supabase.from('guest_requests').select('id,status,created_at').order('created_at', { ascending: false }).limit(5),
      supabase.from('tasks').select('id,status,created_at,title').order('created_at', { ascending: false }).limit(5),
    ]) as ActivityResponse[];
    const error = [bookings, requests, tasks].find((result) => result.error)?.error;
    if (error) return { state: 'error', error: error.message, items: [] };

    const items: RecentRecord[] = [
      ...(bookings.data ?? []).map((row) => ({ ...row, kind: 'booking' as const, createdAt: row.created_at })),
      ...(requests.data ?? []).map((row) => ({ ...row, kind: 'request' as const, createdAt: row.created_at })),
      ...(tasks.data ?? []).map((row) => ({ ...row, kind: 'task' as const, createdAt: row.created_at })),
    ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8);
    return { state: 'available', items };
  } catch (error) {
    return {
      state: 'error',
      error: error instanceof Error ? error.message : String(error),
      items: [],
    };
  }
}

export async function fetchDashboardData(isAdmin: boolean): Promise<DashboardData> {
  const roomQueries = await Promise.all([
    metricFromCount(supabase.from('rooms').select('id', { count: 'exact', head: true })),
    ...roomStatuses.map((status) => metricFromCount(
      supabase.from('rooms').select('id', { count: 'exact', head: true }).eq('status', status)
    )),
  ]);
  const [totalRooms, ...roomStatusCounts] = roomQueries;
  const byStatus = Object.fromEntries(
    roomStatuses.map((status, index) => [status, roomStatusCounts[index]])
  ) as Record<RoomStatus, DashboardMetric>;

  if (!isAdmin) {
    return {
      fetchedAt: new Date(),
      rooms: { total: totalRooms, byStatus },
      ...restrictedData(),
    };
  }

  const now = new Date().toISOString();
  const [
    bookingsTotal,
    bookingsPending,
    tasksOpen,
    tasksOverdue,
    requestsOpen,
    requestsNew,
    feedback,
    employeesActive,
    departmentsTotal,
    recentRecords,
  ] = await Promise.all([
    metricFromCount(supabase.from('bookings').select('id', { count: 'exact', head: true })),
    metricFromCount(supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    metricFromCount(supabase.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['pending', 'assigned', 'in_progress'])),
    metricFromCount(supabase.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['pending', 'assigned', 'in_progress']).lt('due_at', now)),
    metricFromCount(supabase.from('guest_requests').select('id', { count: 'exact', head: true }).in('status', ['new', 'classified', 'processing'])),
    metricFromCount(supabase.from('guest_requests').select('id', { count: 'exact', head: true }).eq('status', 'new')),
    fetchFeedback(),
    metricFromCount(supabase.from('employees').select('id', { count: 'exact', head: true }).eq('is_active', true)),
    metricFromCount(supabase.from('departments').select('id', { count: 'exact', head: true })),
    fetchRecentRecords(),
  ]);

  return {
    fetchedAt: new Date(),
    rooms: { total: totalRooms, byStatus },
    bookings: { total: bookingsTotal, pending: bookingsPending },
    tasks: { open: tasksOpen, overdue: tasksOverdue },
    requests: { open: requestsOpen, new: requestsNew },
    feedback,
    employees: { active: employeesActive },
    departments: { total: departmentsTotal },
    recentRecords,
  };
}
