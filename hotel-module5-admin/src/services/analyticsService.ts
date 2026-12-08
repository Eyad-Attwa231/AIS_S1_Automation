import { supabase } from '../lib/supabase';
import type {
  BookingStatus,
  GuestRequestCategory,
  GuestRequestStatus,
  Priority,
  RoomStatus,
  Sentiment,
  TaskStatus,
} from '../types/database';
import { filterAnalyticsDataByRange, normalizeAnalyticsData } from './analyticsEngine';

export interface AnalyticsDataset<T> {
  state: 'available' | 'error';
  rows: T[];
  error?: string;
  validationRejectedCount?: number;
}

export interface BookingAnalyticsRow {
  id: string;
  status: BookingStatus;
  check_in: string;
  check_out: string;
  room_id: string | null;
  total_price: number | null;
  created_at: string | null;
}

export type BookingFinancialRow = BookingAnalyticsRow;

export interface RequestAnalyticsRow {
  id: string;
  category: GuestRequestCategory | null;
  status: GuestRequestStatus;
  priority: Priority | null;
  created_at: string;
}

export interface CompletedTaskAnalyticsRow {
  id: string;
  status: TaskStatus;
  completed_at: string;
  due_at: string | null;
  department_id: string | null;
}

export interface OverdueTaskAnalyticsRow {
  id: string;
  status: TaskStatus;
  due_at: string;
  department_id: string | null;
}

export interface DepartmentAnalyticsRow {
  id: string;
  name: string;
}

export interface FeedbackAnalyticsRow {
  id: string;
  rating: number;
  sentiment: Sentiment | null;
  created_at: string;
}

export type FinancialBookingRow = BookingAnalyticsRow;

export interface RoomPricingRow {
  id: string;
  room_number: string;
  room_type: string;
  status: RoomStatus;
  price_per_night: number | null;
}

export interface AnalyticsData {
  bookings: AnalyticsDataset<BookingAnalyticsRow>;
  bookingFinancials: AnalyticsDataset<BookingFinancialRow>;
  requests: AnalyticsDataset<RequestAnalyticsRow>;
  completedTasks: AnalyticsDataset<CompletedTaskAnalyticsRow>;
  overdueTasks: AnalyticsDataset<OverdueTaskAnalyticsRow>;
  feedback: AnalyticsDataset<FeedbackAnalyticsRow>;
  departments: AnalyticsDataset<DepartmentAnalyticsRow>;
  financialBookings: AnalyticsDataset<FinancialBookingRow>;
  roomPricing: AnalyticsDataset<RoomPricingRow>;
}

export type AnalyticsDataSourceKind = 'supabase' | 'test';

/** Providers return contract-shaped rows; the report normalizes every source through one validator. */
export interface AnalyticsDataSource {
  kind: AnalyticsDataSourceKind;
  load: (from: string, to: string) => Promise<unknown>;
}

type RowsResponse<T> = { data: T[] | null; error: { message: string } | null };

async function fetchAllPages<T>(
  buildQuery: (from: number, to: number) => PromiseLike<RowsResponse<T>>
): Promise<AnalyticsDataset<T>> {
  const pageSize = 1000;
  const rows: T[] = [];
  try {
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await buildQuery(from, from + pageSize - 1);
      if (error) return { state: 'error', rows: [], error: error.message };
      const page = data ?? [];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    return { state: 'available', rows };
  } catch (error) {
    return {
      state: 'error',
      rows: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function timestampRange(from: string, to: string): { start: string; end: string } {
  if (!isCalendarDate(from) || !isCalendarDate(to)) {
    throw new Error('Analytics dates must be valid calendar dates in YYYY-MM-DD format.');
  }
  if (from > to) throw new Error('Analytics start date must be on or before the end date.');
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
  const [toYear, toMonth, toDay] = to.split('-').map(Number);
  const start = new Date(fromYear, fromMonth - 1, fromDay).toISOString();
  const end = new Date(toYear, toMonth - 1, toDay + 1).toISOString();
  return { start, end };
}

function isCalendarDate(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function nextDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(year, month - 1, day + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

async function fetchSupabaseAnalyticsData(from: string, to: string): Promise<unknown> {
  const timestamps = timestampRange(from, to);
  const tomorrow = nextDate(to);
  const now = new Date().toISOString();
  const openTaskStatuses: TaskStatus[] = ['pending', 'assigned', 'in_progress'];

  const [bookings, requests, completedTasks, overdueTasks, feedback, departments, financialBookings, roomPricing] = await Promise.all([
    fetchAllPages((start, end) => supabase
      .from('bookings')
      .select('id,status,check_in,check_out,room_id,total_price,created_at')
      .gte('check_in', from)
      .lt('check_in', tomorrow)
      .order('check_in', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('guest_requests')
      .select('id,category,status,priority,created_at')
      .gte('created_at', timestamps.start)
      .lt('created_at', timestamps.end)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('tasks')
      .select('id,status,completed_at,due_at,department_id')
      .eq('status', 'completed')
      .gte('completed_at', timestamps.start)
      .lt('completed_at', timestamps.end)
      .order('completed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('tasks')
      .select('id,status,due_at,department_id')
      .in('status', openTaskStatuses)
      .gte('due_at', timestamps.start)
      .lt('due_at', timestamps.end)
      .lt('due_at', now)
      .order('due_at', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('feedback')
      .select('id,rating,sentiment,created_at')
      .gte('created_at', timestamps.start)
      .lt('created_at', timestamps.end)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('departments')
      .select('id,name')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('bookings')
      .select('id,status,room_id,check_in,check_out,total_price,created_at')
      .gte('created_at', timestamps.start)
      .lt('created_at', timestamps.end)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
    fetchAllPages((start, end) => supabase
      .from('rooms')
      .select('id,room_number,room_type,status,price_per_night')
      .order('room_type', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end)),
  ]);

  return { bookings, requests, completedTasks, overdueTasks, feedback, departments, financialBookings, roomPricing };
}

export const supabaseAnalyticsDataSource: AnalyticsDataSource = {
  kind: 'supabase',
  load: fetchSupabaseAnalyticsData,
};

export async function fetchAnalyticsData(
  from: string,
  to: string,
  source: AnalyticsDataSource = supabaseAnalyticsDataSource,
): Promise<AnalyticsData> {
  // Validate the inclusive calendar range even for alternate/test providers.
  timestampRange(from, to);
  const result = await source.load(from, to);
  return filterAnalyticsDataByRange(normalizeAnalyticsData(result), from, to);
}
