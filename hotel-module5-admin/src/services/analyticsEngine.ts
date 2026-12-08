import type {
  AnalyticsData,
  AnalyticsDataset,
  BookingAnalyticsRow,
  CompletedTaskAnalyticsRow,
  DepartmentAnalyticsRow,
  FeedbackAnalyticsRow,
  FinancialBookingRow,
  OverdueTaskAnalyticsRow,
  RequestAnalyticsRow,
  RoomPricingRow,
} from './analyticsService';
import type { BookingStatus, RoomStatus, TaskStatus } from '../types/database';

const bookingStatuses = new Set<BookingStatus>([
  'pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled',
]);
const requestStatuses = new Set(['new', 'classified', 'processing', 'resolved', 'cancelled']);
const openTaskStatuses = new Set<TaskStatus>(['pending', 'assigned', 'in_progress']);
const completedTaskStatuses = new Set<TaskStatus>(['completed']);
const roomStatuses = new Set<RoomStatus>(['available', 'occupied', 'dirty', 'cleaning', 'ready', 'maintenance']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isBookingRow(value: unknown): value is BookingAnalyticsRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && bookingStatuses.has(value.status as BookingStatus)
    && isValidCalendarDate(value.check_in)
    && isValidCalendarDate(value.check_out)
    && value.check_out > value.check_in
    && isNullableFiniteNumber(value.total_price)
    && (value.created_at === null || isValidTimestamp(value.created_at))
    && (value.room_id === null || isNonEmptyString(value.room_id));
}

function isRequestRow(value: unknown): value is RequestAnalyticsRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && requestStatuses.has(String(value.status))
    && (value.category === null || typeof value.category === 'string')
    && (value.priority === null || typeof value.priority === 'string')
    && isValidTimestamp(value.created_at);
}

function isCompletedTaskRow(value: unknown): value is CompletedTaskAnalyticsRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && completedTaskStatuses.has(value.status as TaskStatus)
    && isValidTimestamp(value.completed_at)
    && (value.due_at === null || isValidTimestamp(value.due_at))
    && isNullableString(value.department_id);
}

function isOverdueTaskRow(value: unknown): value is OverdueTaskAnalyticsRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && openTaskStatuses.has(value.status as TaskStatus)
    && isValidTimestamp(value.due_at)
    && isNullableString(value.department_id);
}

function isDepartmentRow(value: unknown): value is DepartmentAnalyticsRow {
  return isRecord(value) && isNonEmptyString(value.id) && isNonEmptyString(value.name);
}

function isFeedbackRow(value: unknown): value is FeedbackAnalyticsRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && Number.isInteger(value.rating)
    && Number(value.rating) >= 1
    && Number(value.rating) <= 5
    && isNullableString(value.sentiment)
    && isValidTimestamp(value.created_at);
}

function isFinancialBookingRow(value: unknown): value is FinancialBookingRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && bookingStatuses.has(value.status as BookingStatus)
    && (value.room_id === null || isNonEmptyString(value.room_id))
    && isValidCalendarDate(value.check_in)
    && isValidCalendarDate(value.check_out)
    && value.check_out > value.check_in
    && isNullableFiniteNumber(value.total_price)
    && (value.created_at === null || isValidTimestamp(value.created_at));
}

function isRoomPricingRow(value: unknown): value is RoomPricingRow {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && isNonEmptyString(value.room_number)
    && isNonEmptyString(value.room_type)
    && roomStatuses.has(value.status as RoomStatus)
    && isNullableFiniteNumber(value.price_per_night);
}

function normalizeDataset<T>(
  input: unknown,
  validate: (row: unknown) => row is T,
  label: string,
): AnalyticsDataset<T> {
  if (!isRecord(input)) {
    return { state: 'error', rows: [], error: `${label} dataset is unavailable.` };
  }
  if (input.state === 'error') {
    return {
      state: 'error',
      rows: [],
      error: typeof input.error === 'string' ? input.error : `${label} query failed.`,
    };
  }
  if (input.state !== 'available' || !Array.isArray(input.rows)) {
    return { state: 'error', rows: [], error: `${label} dataset has an invalid structure.` };
  }

  const rows: T[] = [];
  const ids = new Set<string>();
  let rejectedCount = 0;
  for (const candidate of input.rows) {
    if (!validate(candidate) || !isRecord(candidate) || !isNonEmptyString(candidate.id)) {
      rejectedCount += 1;
      continue;
    }
    if (ids.has(candidate.id)) {
      rejectedCount += 1;
      continue;
    }
    ids.add(candidate.id);
    rows.push(candidate as T);
  }

  return {
    state: 'available',
    rows,
    ...(rejectedCount ? { validationRejectedCount: rejectedCount } : {}),
  };
}

/**
 * Converts the verified SQL adapter result (or a test provider result) into the
 * single model consumed by the report. Invalid and duplicate rows are excluded
 * with a visible per-section count; missing sections remain unavailable.
 */
export function normalizeAnalyticsData(input: unknown): AnalyticsData {
  if (!isRecord(input)) {
    const unavailable = (name: string) => ({ state: 'error' as const, rows: [], error: `${name} dataset is unavailable.` });
    return {
      bookings: unavailable('Bookings'),
      bookingFinancials: unavailable('Booking financials'),
      requests: unavailable('Guest requests'),
      completedTasks: unavailable('Completed tasks'),
      overdueTasks: unavailable('Overdue tasks'),
      feedback: unavailable('Feedback'),
      departments: unavailable('Departments'),
      financialBookings: unavailable('Financial bookings'),
      roomPricing: unavailable('Room pricing'),
    };
  }

  const bookings = normalizeDataset(input.bookings, isBookingRow, 'Bookings');
  return {
    bookings,
    bookingFinancials: bookings,
    requests: normalizeDataset(input.requests, isRequestRow, 'Guest requests'),
    completedTasks: normalizeDataset(input.completedTasks, isCompletedTaskRow, 'Completed tasks'),
    overdueTasks: normalizeDataset(input.overdueTasks, isOverdueTaskRow, 'Overdue tasks'),
    feedback: normalizeDataset(input.feedback, isFeedbackRow, 'Feedback'),
    departments: normalizeDataset(input.departments, isDepartmentRow, 'Departments'),
    financialBookings: normalizeDataset(input.financialBookings, isFinancialBookingRow, 'Financial bookings'),
    roomPricing: normalizeDataset(input.roomPricing, isRoomPricingRow, 'Room pricing'),
  };
}

function matchesLocalDate(value: string | null | undefined, from: string, to: string): boolean {
  if (!value) return false;
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : Number.isFinite(Date.parse(value))
      ? (() => {
        const date = new Date(value);
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      })()
      : '';
  return dateKey >= from && dateKey <= to;
}

/** Applies the same report date semantics to SQL responses and injected test sources. */
export function filterAnalyticsDataByRange(
  data: AnalyticsData,
  from: string,
  to: string,
  now = new Date(),
): AnalyticsData {
  const filtered = <T,>(dataset: AnalyticsDataset<T>, predicate: (row: T) => boolean): AnalyticsDataset<T> =>
    dataset.state === 'available' ? { ...dataset, rows: dataset.rows.filter(predicate) } : dataset;
  const bookings = filtered(data.bookings, (row) => matchesLocalDate(row.check_in, from, to));
  return {
    ...data,
    bookings,
    bookingFinancials: bookings,
    requests: filtered(data.requests, (row) => matchesLocalDate(row.created_at, from, to)),
    completedTasks: filtered(data.completedTasks, (row) => matchesLocalDate(row.completed_at, from, to)),
    overdueTasks: filtered(data.overdueTasks, (row) => matchesLocalDate(row.due_at, from, to) && Date.parse(row.due_at) < now.getTime()),
    feedback: filtered(data.feedback, (row) => matchesLocalDate(row.created_at, from, to)),
    financialBookings: filtered(data.financialBookings, (row) => matchesLocalDate(row.created_at, from, to)),
  };
}

export interface AnalyticsOverviewSummary {
  bookings: number | null;
  requests: number | null;
  completedTasks: number | null;
  overdueTasks: number | null;
  averageRating: number | null;
  feedbackCount: number | null;
}

/** Summary-card calculations shared by the UI and CSV export. */
export function calculateAnalyticsOverview(data: AnalyticsData): AnalyticsOverviewSummary {
  const count = <T,>(dataset: AnalyticsDataset<T>) => dataset.state === 'available' ? dataset.rows.length : null;
  const feedbackCount = count(data.feedback);
  return {
    bookings: count(data.bookings),
    requests: count(data.requests),
    completedTasks: count(data.completedTasks),
    overdueTasks: count(data.overdueTasks),
    feedbackCount,
    averageRating: data.feedback.state === 'available' && data.feedback.rows.length
      ? Math.round(data.feedback.rows.reduce((total, row) => total + row.rating, 0) / data.feedback.rows.length * 10) / 10
      : null,
  };
}

export interface FinancialAnalyticsMetric {
  key: string;
  label: string;
  value: number;
}

export interface FinancialAnalyticsSummary {
  totalBookingCount: number;
  positivePriceBookingCount: number;
  zeroPriceBookingCount: number;
  missingPriceBookingCount: number;
  cancelledBookingCount: number;
  negativePriceCount: number;
  missingRoomLinkCount: number | null;
  missingRoomPriceCount: number | null;
  zeroRoomPriceCount: number | null;
  invalidRoomPriceCount: number | null;
  bookingValueByStatus: FinancialAnalyticsMetric[];
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Pure calculation shared by SQL results and isolated test fixtures. */
export function calculateFinancialAnalytics(
  bookings: FinancialBookingRow[],
  rooms: RoomPricingRow[],
  statuses: BookingStatus[] = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled'],
  roomDataAvailable = true,
): FinancialAnalyticsSummary {
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const valueByStatus = statuses.map((status) => ({
    key: status,
    label: status,
    value: rounded(sum(bookings
      .filter((booking) => booking.status === status && booking.total_price !== null && booking.total_price > 0)
      .map((booking) => booking.total_price!))),
  }));

  return {
    totalBookingCount: bookings.length,
    positivePriceBookingCount: bookings.filter((booking) => booking.total_price !== null && booking.total_price > 0).length,
    zeroPriceBookingCount: bookings.filter((booking) => booking.total_price === 0).length,
    missingPriceBookingCount: bookings.filter((booking) => booking.total_price === null).length,
    cancelledBookingCount: bookings.filter((booking) => booking.status === 'cancelled').length,
    negativePriceCount: bookings.filter((booking) => booking.total_price !== null && booking.total_price < 0).length,
    missingRoomLinkCount: roomDataAvailable ? bookings.filter((booking) => !booking.room_id || !roomById.has(booking.room_id)).length : null,
    missingRoomPriceCount: roomDataAvailable ? rooms.filter((room) => room.price_per_night === null).length : null,
    zeroRoomPriceCount: roomDataAvailable ? rooms.filter((room) => room.price_per_night === 0).length : null,
    invalidRoomPriceCount: roomDataAvailable ? rooms.filter((room) => room.price_per_night !== null && room.price_per_night < 0).length : null,
    bookingValueByStatus: valueByStatus,
  };
}
