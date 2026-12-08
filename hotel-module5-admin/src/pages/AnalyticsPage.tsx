import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, Download, LockKeyhole, RefreshCw, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { EmptyState } from '../components/shared/EmptyState';
import { ErrorState } from '../components/shared/ErrorState';
import { FilterBar } from '../components/shared/FilterBar';
import { FormInput } from '../components/shared/FormInput';
import { LoadingState } from '../components/shared/LoadingState';
import { SelectField } from '../components/shared/SelectField';
import { cn } from '../lib/utils';
import {
  fetchAnalyticsData,
  type AnalyticsData,
  type AnalyticsDataSource,
  type AnalyticsDataSourceKind,
  type AnalyticsDataset,
  type CompletedTaskAnalyticsRow,
  type DepartmentAnalyticsRow,
  type FeedbackAnalyticsRow,
  type FinancialBookingRow,
  type OverdueTaskAnalyticsRow,
  supabaseAnalyticsDataSource,
} from '../services/analyticsService';
import { calculateAnalyticsOverview, calculateFinancialAnalytics } from '../services/analyticsEngine';
import type { BookingStatus, GuestRequestCategory, GuestRequestStatus, Priority, Sentiment } from '../types/database';

interface DateRange { from: string; to: string }
interface ReportResult { data: AnalyticsData; range: DateRange; source: AnalyticsDataSourceKind }
interface ReportFilters { bookingStatus: BookingStatus | ''; roomId: string; roomType: string; requestCategory: GuestRequestCategory | '' }
interface CountDatum { key: string; label: string; value: number }
interface TrendDatum { key: string; label: string; value: number }
type BucketSize = 'day' | 'week' | 'month';
type ReportSection = 'overview' | 'bookings' | 'operations' | 'financial' | 'records';

const reportSections: ReportSection[] = ['overview', 'bookings', 'operations', 'financial', 'records'];

const bookingStatuses: BookingStatus[] = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled'];
const requestCategories: GuestRequestCategory[] = ['housekeeping', 'maintenance', 'room_service', 'complaint', 'other'];
const requestStatuses: GuestRequestStatus[] = ['new', 'classified', 'processing', 'resolved', 'cancelled'];
const priorities: Priority[] = ['urgent', 'high', 'normal', 'low'];
const sentiments: Sentiment[] = ['positive', 'neutral', 'negative'];

function localDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function createInitialRange(): DateRange {
  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  return { from: localDateString(from), to: localDateString(today) };
}

function filterDataset<T>(dataset: AnalyticsDataset<T>, predicate: (row: T) => boolean): AnalyticsDataset<T> {
  if (dataset.state === 'error') return dataset;
  return { ...dataset, rows: dataset.rows.filter(predicate) };
}

function filterAnalyticsData(data: AnalyticsData, filters: ReportFilters): AnalyticsData {
  const roomSourceAvailable = data.roomPricing.state === 'available';
  const matchingRooms = roomSourceAvailable
    ? data.roomPricing.rows.filter((room) =>
      (!filters.roomId || room.id === filters.roomId)
      && (!filters.roomType || room.room_type === filters.roomType))
    : [];
  const matchingRoomIds = new Set(matchingRooms.map((room) => room.id));
  const roomFilterActive = roomSourceAvailable && Boolean(filters.roomId || filters.roomType);
  const bookings = filterDataset(data.bookings, (row) =>
    (!filters.bookingStatus || row.status === filters.bookingStatus)
    && (!roomFilterActive || (row.room_id !== null && matchingRoomIds.has(row.room_id))));

  return {
    ...data,
    bookings,
    bookingFinancials: bookings,
    requests: filterDataset(data.requests, (row) =>
      !filters.requestCategory || row.category === filters.requestCategory),
    financialBookings: filterDataset(data.financialBookings, (row) =>
      (!filters.bookingStatus || row.status === filters.bookingStatus)
      && (!roomFilterActive || (row.room_id !== null && matchingRoomIds.has(row.room_id)))),
    roomPricing: data.roomPricing.state === 'available'
      ? { ...data.roomPricing, rows: matchingRooms }
      : data.roomPricing,
  };
}

function dateForKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function dateKeyForValue(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return localDateString(date);
}

function bucketSizeForRange(range: DateRange): BucketSize {
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const days = Math.floor((to - from) / 86_400_000) + 1;
  return days <= 62 ? 'day' : days <= 210 ? 'week' : 'month';
}

function bucketKey(dateKey: string, size: BucketSize): string {
  const date = dateForKey(dateKey);
  if (size === 'day') return dateKey;
  if (size === 'month') return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);
  return localDateString(date);
}

function allBucketKeys(range: DateRange, size: BucketSize): string[] {
  let current = dateForKey(range.from);
  const end = dateForKey(range.to);
  if (size === 'week') {
    const offset = (current.getDay() + 6) % 7;
    current.setDate(current.getDate() - offset);
  } else if (size === 'month') {
    current.setDate(1);
  }
  const keys: string[] = [];
  while (current <= end) {
    keys.push(localDateString(current));
    if (size === 'day') current.setDate(current.getDate() + 1);
    else if (size === 'week') current.setDate(current.getDate() + 7);
    else current.setMonth(current.getMonth() + 1);
  }
  return keys;
}

function formatBucket(key: string, size: BucketSize, language: string): string {
  const date = dateForKey(key);
  const options: Intl.DateTimeFormatOptions = size === 'month'
    ? { month: 'short', year: 'numeric' }
    : size === 'week'
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric' };
  return date.toLocaleDateString(language, options);
}

function countBy<T>(rows: T[], keyFor: (row: T) => string, labelFor: (key: string) => string, allKeys: string[]): CountDatum[] {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = keyFor(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return allKeys.map((key) => ({ key, label: labelFor(key), value: counts.get(key) ?? 0 }));
}

function countSeries<T>(rows: T[], getDate: (row: T) => string, range: DateRange, language: string): TrendDatum[] {
  const size = bucketSizeForRange(range);
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = bucketKey(dateKeyForValue(getDate(row)), size);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return allBucketKeys(range, size).map((key) => ({ key, label: formatBucket(key, size, language), value: counts.get(key) ?? 0 }));
}

function averageRatingSeries(rows: FeedbackAnalyticsRow[], range: DateRange, language: string): TrendDatum[] {
  const size = bucketSizeForRange(range);
  const values = new Map<string, { total: number; count: number }>();
  rows.forEach((row) => {
    const key = bucketKey(dateKeyForValue(row.created_at), size);
    const current = values.get(key) ?? { total: 0, count: 0 };
    current.total += row.rating;
    current.count += 1;
    values.set(key, current);
  });
  // Do not manufacture a zero rating for periods with no feedback.
  return allBucketKeys(range, size)
    .filter((key) => values.has(key))
    .map((key) => ({
      key,
      label: formatBucket(key, size, language),
      value: Math.round((values.get(key)!.total / values.get(key)!.count) * 10) / 10,
    }));
}

function sumSeries(rows: FinancialBookingRow[], range: DateRange, language: string): TrendDatum[] {
  const size = bucketSizeForRange(range);
  const totals = new Map<string, number>();
  rows.forEach((row) => {
    if (
      row.total_price === null
      || row.total_price <= 0
    ) return;
    const key = bucketKey(dateKeyForValue(row.check_in), size);
    totals.set(key, (totals.get(key) ?? 0) + row.total_price);
  });
  return allBucketKeys(range, size).map((key) => ({
    key,
    label: formatBucket(key, size, language),
    value: Math.round((totals.get(key) ?? 0) * 100) / 100,
  }));
}

function formatAmount(value: number, language: string): string {
  return value.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function categoryLabel(key: string, t: (key: string) => string): string {
  if (key === 'unclassified') return t('analytics.unclassified');
  const translation = t(`category.${key}`);
  return translation === `category.${key}` ? key : translation;
}

function translatedOrRaw(key: string, prefix: string, t: (key: string) => string): string {
  const translation = t(`${prefix}.${key}`);
  return translation === `${prefix}.${key}` ? key : translation;
}

function sentimentLabel(key: string, t: (key: string) => string): string {
  if (key === 'pending') return t('analytics.analysis_pending');
  return translatedOrRaw(key, 'sentiment', t);
}

function makeCsv(data: AnalyticsData, range: DateRange, t: (key: string) => string, language: string): string {
  const output: Array<Array<string | number>> = [[t('analytics.csv_section'), t('analytics.csv_period'), t('analytics.csv_measure'), t('analytics.csv_value')]];
  const add = (section: string, period: string, measure: string, value: string | number) => output.push([section, period, measure, value]);
  const overview = calculateAnalyticsOverview(data);
  const summaryRows: Array<[string, string, number | null]> = [
    [t('analytics.summary_bookings'), t('analytics.total_bookings'), overview.bookings],
    [t('analytics.summary_requests'), t('analytics.total_requests'), overview.requests],
    [t('analytics.summary_completions'), t('analytics.completed_tasks'), overview.completedTasks],
    [t('analytics.summary_overdue'), t('analytics.currently_overdue'), overview.overdueTasks],
    [t('analytics.summary_feedback'), t('analytics.average_rating'), overview.averageRating],
  ];
  summaryRows.forEach(([, measure, value]) => {
    if (value !== null) add(t('analytics.overview'), `${range.from} — ${range.to}`, measure, value);
  });

  if (data.bookings.state === 'available') {
    add(t('analytics.bookings'), `${range.from} — ${range.to}`, t('analytics.total_bookings'), data.bookings.rows.length);
    [...new Set([...bookingStatuses, ...data.bookings.rows.map((row) => row.status)])].forEach((status) => add(t('analytics.bookings'), translatedOrRaw(status, 'status', t), t('analytics.current_status'), data.bookings.rows.filter((row) => row.status === status).length));
    countSeries(data.bookings.rows, (row) => row.check_in, range, language).forEach((point) => add(t('analytics.bookings'), point.label, t('analytics.checkins'), point.value));
  }
  if (data.requests.state === 'available') {
    add(t('analytics.requests'), `${range.from} — ${range.to}`, t('analytics.total_requests'), data.requests.rows.length);
    const categoryKeys = [...new Set([...requestCategories, ...data.requests.rows.map((row) => row.category ?? 'unclassified')])];
    categoryKeys.forEach((category) => add(t('analytics.requests'), categoryLabel(category, t), t('analytics.category'), data.requests.rows.filter((row) => (row.category ?? 'unclassified') === category).length));
    [...new Set([...requestStatuses, ...data.requests.rows.map((row) => row.status)])].forEach((status) => add(t('analytics.requests'), translatedOrRaw(status, 'status', t), t('analytics.current_status'), data.requests.rows.filter((row) => row.status === status).length));
    [...new Set([...priorities, ...data.requests.rows.map((row) => row.priority ?? 'unclassified')])].forEach((priority) => add(t('analytics.requests'), priority === 'unclassified' ? t('analytics.unclassified') : translatedOrRaw(priority, 'priority', t), t('analytics.priority'), data.requests.rows.filter((row) => (row.priority ?? 'unclassified') === priority).length));
  }
  if (data.completedTasks.state === 'available') {
    add(t('analytics.tasks'), `${range.from} — ${range.to}`, t('analytics.completed_tasks'), data.completedTasks.rows.length);
    countSeries(data.completedTasks.rows, (row) => row.completed_at, range, language).forEach((point) => add(t('analytics.tasks'), point.label, t('analytics.completed_tasks'), point.value));
  }
  if (data.overdueTasks.state === 'available') {
    add(t('analytics.tasks'), `${range.from} — ${range.to}`, t('analytics.currently_overdue'), data.overdueTasks.rows.length);
  }
  if (data.departments.state === 'available' && data.completedTasks.state === 'available' && data.overdueTasks.state === 'available') {
    getDepartmentPerformance(data.completedTasks.rows, data.overdueTasks.rows, data.departments.rows).forEach((row) => {
      const departmentName = row.name === 'unassigned' ? t('analytics.unassigned') : row.name;
      add(t('analytics.department_performance'), departmentName, t('analytics.completed_tasks'), row.completed);
      add(t('analytics.department_performance'), departmentName, t('analytics.currently_overdue'), row.overdue);
      if (row.onTimePercent !== null) add(t('analytics.department_performance'), departmentName, t('analytics.on_time_completion'), row.onTimePercent);
    });
  }
  if (data.feedback.state === 'available') {
    const ratingsAreValid = data.feedback.rows.every((row) => Number.isInteger(row.rating) && row.rating >= 1 && row.rating <= 5);
    if (ratingsAreValid) {
      add(t('analytics.feedback'), `${range.from} — ${range.to}`, t('analytics.response_count'), data.feedback.rows.length);
    }
    if (ratingsAreValid && data.feedback.rows.length > 0) {
      add(t('analytics.feedback'), `${range.from} — ${range.to}`, t('analytics.average_rating'), Math.round(data.feedback.rows.reduce((sum, row) => sum + row.rating, 0) / data.feedback.rows.length * 10) / 10);
      [1, 2, 3, 4, 5].forEach((rating) => add(t('analytics.feedback'), `${rating} / 5`, t('analytics.rating_count'), data.feedback.rows.filter((row) => row.rating === rating).length));
      [...new Set([...sentiments, ...data.feedback.rows.map((row) => row.sentiment ?? 'pending')])].forEach((sentiment) => add(t('analytics.feedback'), sentimentLabel(sentiment, t), t('analytics.sentiment'), data.feedback.rows.filter((row) => (row.sentiment ?? 'pending') === sentiment).length));
      averageRatingSeries(data.feedback.rows, range, language).forEach((point) => add(t('analytics.feedback'), point.label, t('analytics.average_rating'), point.value));
    }
  }
  if (data.bookingFinancials.state === 'available') {
    const roomsAvailable = data.roomPricing.state === 'available';
    const financial = calculateFinancialAnalytics(
      data.bookingFinancials.rows,
      roomsAvailable ? data.roomPricing.rows : [],
      bookingStatuses,
      roomsAvailable,
    );
    add(t('analytics.financial'), `${range.from} — ${range.to}`, t('analytics.financial_total_value'), financial.totalBookingCount);
    add(t('analytics.financial'), `${range.from} — ${range.to}`, t('analytics.financial_positive_count'), financial.positivePriceBookingCount);
    add(t('analytics.financial'), `${range.from} — ${range.to}`, t('analytics.financial_zero_count'), financial.zeroPriceBookingCount);
    add(t('analytics.financial'), `${range.from} — ${range.to}`, t('analytics.financial_missing_count'), financial.missingPriceBookingCount);
    add(t('analytics.financial'), `${range.from} — ${range.to}`, t('analytics.financial_cancelled_count'), financial.cancelledBookingCount);
    financial.bookingValueByStatus.forEach((row) => add(t('analytics.financial_by_status'), translatedOrRaw(row.key, 'status', t), t('analytics.financial_total_value'), row.value));
    sumSeries(data.bookingFinancials.rows, range, language).forEach((point) => add(t('analytics.financial_trend'), point.label, t('analytics.financial_total_value'), point.value));
    add(t('analytics.financial_quality'), `${range.from} — ${range.to}`, t('analytics.negative_booking_prices'), financial.negativePriceCount);
    if (financial.missingRoomLinkCount !== null) add(t('analytics.financial_quality'), `${range.from} — ${range.to}`, t('analytics.missing_room_links'), financial.missingRoomLinkCount);
    if (financial.missingRoomPriceCount !== null) add(t('analytics.financial_quality'), `${range.from} — ${range.to}`, t('analytics.missing_room_prices'), financial.missingRoomPriceCount);
    if (financial.zeroRoomPriceCount !== null) add(t('analytics.financial_quality'), `${range.from} — ${range.to}`, t('analytics.zero_room_prices'), financial.zeroRoomPriceCount);
    if (financial.invalidRoomPriceCount !== null) add(t('analytics.financial_quality'), `${range.from} — ${range.to}`, t('analytics.invalid_room_prices'), financial.invalidRoomPriceCount);
    data.bookingFinancials.rows.forEach((row) => {
      add(t('analytics.financial_details'), row.id, t('analytics.current_status'), translatedOrRaw(row.status, 'status', t));
      add(t('analytics.financial_details'), row.id, t('analytics.financial_created'), row.created_at ? new Date(row.created_at).toLocaleString(language) : t('dashboard.unavailable'));
      add(t('analytics.financial_details'), row.id, t('analytics.financial_stay'), `${row.check_in} – ${row.check_out}`);
      add(t('analytics.financial_details'), row.id, t('analytics.financial_amount'), row.total_price ?? t('dashboard.unavailable'));
    });
  }
  if (data.financialBookings.state === 'available') {
    data.financialBookings.rows.forEach((row) => {
      add(t('analytics.records'), row.id, t('analytics.current_status'), translatedOrRaw(row.status, 'status', t));
      add(t('analytics.records'), row.id, t('analytics.financial_created'), row.created_at ? new Date(row.created_at).toLocaleString(language) : t('dashboard.unavailable'));
      add(t('analytics.records'), row.id, t('analytics.financial_stay'), `${row.check_in} – ${row.check_out}`);
      add(t('analytics.records'), row.id, t('analytics.financial_amount'), row.total_price ?? t('dashboard.unavailable'));
    });
  }
  if (data.roomPricing.state === 'available') {
    data.roomPricing.rows.forEach((room) => {
      add(t('analytics.current_room_price_section'), room.room_number, t('analytics.filter_room_type'), room.room_type);
      add(t('analytics.current_room_price_section'), room.room_number, t('analytics.current_status'), translatedOrRaw(room.status, 'status', t));
      add(t('analytics.current_room_price_section'), room.room_number, t('analytics.current_room_price_per_night'), room.price_per_night === null ? t('analytics.room_price_unavailable') : room.price_per_night);
    });
  }

  return output.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

export const AnalyticsPage: React.FC<{ dataSource?: AnalyticsDataSource }> = ({ dataSource = supabaseAnalyticsDataSource }) => {
  const { isAdmin, openLoginModal } = useAuth();
  const { t, language } = useLanguage();
  const initialRange = useRef(createInitialRange());
  const [range, setRange] = useState<DateRange>(initialRange.current);
  const [report, setReport] = useState<ReportResult | null>(null);
  const [activeSection, setActiveSection] = useState<ReportSection>('overview');
  const [filters, setFilters] = useState<ReportFilters>({ bookingStatus: '', roomId: '', roomType: '', requestCategory: '' });
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (nextRange: DateRange, isRefresh = false) => {
    if (!isAdmin) return;
    setRangeError(null);
    setLoadError(null);
    setLoading(true);
    setRefreshing(isRefresh);
    setReport(null);
    try {
      const data = await fetchAnalyticsData(nextRange.from, nextRange.to, dataSource);
      setReport({ data, range: nextRange, source: dataSource.kind });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin, dataSource]);

  useEffect(() => {
    if (isAdmin) void load(initialRange.current);
  }, [isAdmin, load]);

  const visibleData = report ? filterAnalyticsData(report.data, filters) : null;
  const hasExportableRows = !!visibleData && [
    visibleData.bookings,
    visibleData.requests,
    visibleData.completedTasks,
    visibleData.overdueTasks,
    visibleData.feedback,
    visibleData.bookingFinancials,
    visibleData.financialBookings,
    visibleData.roomPricing,
  ].some((dataset) => dataset.state === 'available' && dataset.rows.length > 0);

  const resetFilters = () => setFilters({ bookingStatus: '', roomId: '', roomType: '', requestCategory: '' });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!range.from || !range.to || range.from > range.to) {
      setRangeError(t('analytics.invalid_range'));
      return;
    }
    void load(range, true);
  };

  const handleExport = () => {
    if (!report || !visibleData || !hasExportableRows) return;
    const csv = `\uFEFF${makeCsv(visibleData, report.range, t, language)}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `hms-analytics-${report.range.from}-to-${report.range.to}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">{t(report?.source === 'test' ? 'analytics.source_test' : 'analytics.source_supabase')}</span>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">{t('analytics.verified_fields')}</span>
        </div>
        <h2 className="text-xl font-bold text-text-main">{t('nav.analytics')}</h2>
        <p className="text-sm text-text-muted mt-1">{t('analytics.subtitle')}</p>
      </div>

      <FilterBar actions={(
        <>
          <button type="button" onClick={handleExport} disabled={!hasExportableRows || loading} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-surface text-sm font-semibold text-text-main hover:bg-background disabled:opacity-50 disabled:cursor-not-allowed">
            <Download className="w-4 h-4" />{t('action.export')} CSV
          </button>
          <button type="button" onClick={resetFilters} disabled={loading || (!filters.bookingStatus && !filters.roomId && !filters.roomType && !filters.requestCategory)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-surface text-sm font-semibold text-text-main hover:bg-background disabled:opacity-50 disabled:cursor-not-allowed">
            {t('analytics.reset_filters')}
          </button>
          <button type="submit" form="analytics-date-filter" disabled={!isAdmin || loading} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed">
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />{t('analytics.apply_range')}
          </button>
        </>
      )}>
        <form id="analytics-date-filter" onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 w-full">
          <FormInput label={t('analytics.from')} type="date" value={range.from} max={range.to} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} disabled={!isAdmin || loading} required />
          <FormInput label={t('analytics.to')} type="date" value={range.to} min={range.from} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} disabled={!isAdmin || loading} required />
          <SelectField
            label={t('analytics.filter_booking_status')}
            value={filters.bookingStatus}
            onChange={(event) => setFilters((current) => ({ ...current, bookingStatus: event.target.value as BookingStatus | '' }))}
            disabled={!isAdmin || loading}
            options={[{ value: '', label: t('analytics.filter_all') }, ...bookingStatuses.map((status) => ({ value: status, label: translatedOrRaw(status, 'status', t) }))]}
          />
          <SelectField
            label={t('analytics.filter_room_type')}
            value={filters.roomType}
            onChange={(event) => setFilters((current) => ({ ...current, roomType: event.target.value, roomId: '' }))}
            disabled={!isAdmin || loading || !report || report.data.roomPricing.state === 'error'}
            options={[{ value: '', label: t('analytics.filter_all') }, ...[...new Set((report?.data.roomPricing.state === 'available' ? report.data.roomPricing.rows : []).map((room) => room.room_type))].map((roomType) => ({ value: roomType, label: roomType }))]}
          />
          <SelectField
            label={t('analytics.filter_room')}
            value={filters.roomId}
            onChange={(event) => setFilters((current) => ({ ...current, roomId: event.target.value }))}
            disabled={!isAdmin || loading || !report || report.data.roomPricing.state === 'error'}
            options={[{ value: '', label: t('analytics.filter_all') }, ...(report?.data.roomPricing.state === 'available' ? report.data.roomPricing.rows : [])
              .filter((room) => !filters.roomType || room.room_type === filters.roomType)
              .map((room) => ({ value: room.id, label: `${room.room_number} · ${room.room_type}` }))]}
          />
          <SelectField
            label={t('analytics.filter_request_category')}
            value={filters.requestCategory}
            onChange={(event) => setFilters((current) => ({ ...current, requestCategory: event.target.value as GuestRequestCategory | '' }))}
            disabled={!isAdmin || loading}
            options={[{ value: '', label: t('analytics.filter_all') }, ...requestCategories.map((category) => ({ value: category, label: categoryLabel(category, t) }))]}
          />
          <p className="self-end pb-2 text-xs text-text-muted">{t('analytics.range_inclusive')}</p>
        </form>
      </FilterBar>

      {rangeError && <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{rangeError}</div>}

      {!isAdmin ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900">
          <div className="flex items-start gap-3"><LockKeyhole className="w-5 h-5 mt-0.5 shrink-0" /><div><h3 className="font-semibold">{t('analytics.admin_required')}</h3><p className="text-sm mt-1">{t('analytics.permission_detail')}</p><button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button></div></div>
        </div>
      ) : loading && !report ? (
        <LoadingState message={t('analytics.loading')} />
      ) : loadError ? (
        <div className="bg-surface rounded-xl border border-border p-8 shadow-sm">
          <ErrorState title={t('analytics.load_error')} message={loadError} onRetry={() => void load(range, true)} />
        </div>
      ) : report ? (
        <>
          {loading && <div role="status" className="text-sm text-text-muted">{t('analytics.refreshing')}</div>}
          <div role="tablist" aria-label={t('analytics.sections')} className="flex gap-2 overflow-x-auto border-b border-border pb-2">
            {reportSections.map((section) => <button
              key={section}
              type="button"
              role="tab"
              aria-selected={activeSection === section}
              onClick={() => setActiveSection(section)}
              className={cn('shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition-colors', activeSection === section ? 'bg-primary text-white' : 'text-text-muted hover:bg-background hover:text-text-main')}
            >{t(`analytics.section_${section}`)}</button>)}
          </div>
          {visibleData && activeSection === 'overview' && <SummaryCards data={visibleData} language={language} t={t} />}
          {visibleData && activeSection === 'bookings' && <BookingsPanel dataset={visibleData.bookings} rooms={visibleData.roomPricing} range={report.range} language={language} t={t} />}
          {visibleData && activeSection === 'operations' && <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <RequestsPanel dataset={visibleData.requests} language={language} t={t} />
            <TasksPanel completed={visibleData.completedTasks} overdue={visibleData.overdueTasks} departments={visibleData.departments} range={report.range} language={language} t={t} />
            <FeedbackPanel dataset={visibleData.feedback} range={report.range} language={language} t={t} />
          </div>}
          {visibleData && activeSection === 'financial' && <div className="space-y-6">
            <FinancialPanel bookings={visibleData.bookingFinancials} rooms={visibleData.roomPricing} range={report.range} language={language} t={t} />
            <RoomHistoryNotice t={t} />
          </div>}
          {visibleData && activeSection === 'records' && <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
            <div className="mb-4"><h3 className="text-base font-bold text-text-main">{t('analytics.financial_details')}</h3><p className="text-xs text-text-muted mt-1">{t('analytics.financial_records_basis')}</p></div>
            {visibleData.financialBookings.state === 'error'
              ? <ErrorState title={t('analytics.section_error')} message={visibleData.financialBookings.error} />
              : visibleData.financialBookings.rows.length === 0
                ? <EmptyState title={t('analytics.no_data')} description={t('analytics.no_data_for_period')} />
                : <FinancialBookingTable rows={visibleData.financialBookings.rows} language={language} t={t} />}
          </section>}
        </>
      ) : null}
    </div>
  );
};

const SummaryCards: React.FC<{ data: AnalyticsData; language: string; t: (key: string) => string }> = ({ data, language, t }) => {
  const summary = calculateAnalyticsOverview(data);
  const cards = [
    { label: t('analytics.summary_bookings'), value: summary.bookings, error: data.bookings.state === 'error' ? data.bookings.error : undefined, icon: <CalendarDays className="w-5 h-5" /> },
    { label: t('analytics.summary_requests'), value: summary.requests, error: data.requests.state === 'error' ? data.requests.error : undefined, icon: <BarChart3 className="w-5 h-5" /> },
    { label: t('analytics.summary_completions'), value: summary.completedTasks, error: data.completedTasks.state === 'error' ? data.completedTasks.error : undefined, icon: <BarChart3 className="w-5 h-5" /> },
    { label: t('analytics.summary_overdue'), value: summary.overdueTasks, error: data.overdueTasks.state === 'error' ? data.overdueTasks.error : undefined, icon: <AlertTriangle className="w-5 h-5" /> },
    { label: t('analytics.summary_feedback'), value: summary.averageRating, error: data.feedback.state === 'error' ? data.feedback.error : undefined, icon: <Star className="w-5 h-5" /> },
  ];
  return <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">{cards.map((card, index) => {
    const value = typeof card.value === 'number'
      ? `${card.value.toLocaleString(language)}${index === 4 ? ' / 5' : ''}`
      : index === 4 && data.feedback.state === 'available' ? t('analytics.no_ratings') : t('analytics.unavailable');
    return <article key={card.label} className="bg-surface rounded-xl border border-border p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-text-muted">{card.label}</p><p className={cn('text-2xl font-bold mt-2', card.error && 'text-danger text-base')}>{value}</p></div><div className="w-10 h-10 rounded-lg bg-primary/5 text-primary flex items-center justify-center shrink-0">{card.icon}</div></div>{card.error && <p className="text-xs text-danger mt-2">{card.error}</p>}</article>;
  })}</div>;
};

const BookingsPanel: React.FC<{ dataset: AnalyticsData['bookings']; rooms: AnalyticsData['roomPricing']; range: DateRange; language: string; t: (key: string) => string }> = ({ dataset, rooms, range, language, t }) => {
  const trend = dataset.state === 'available' ? countSeries(dataset.rows, (row) => row.check_in, range, language) : [];
  const statuses = dataset.state === 'available' ? countBy(dataset.rows, (row) => row.status, (key) => translatedOrRaw(key, 'status', t), [...new Set([...bookingStatuses, ...dataset.rows.map((row) => row.status)])]) : [];
  const counts = calculateFinancialAnalytics(dataset.state === 'available' ? dataset.rows : [], [], bookingStatuses, false);
  return <AnalyticsPanel title={t('analytics.bookings')} description={t('analytics.booking_basis')} state={dataset.state} error={dataset.error} empty={dataset.rows.length === 0 && !(dataset.validationRejectedCount ?? 0)} t={t}>
    {(dataset.validationRejectedCount ?? 0) > 0 && <ValidationNotice count={dataset.validationRejectedCount!} language={language} t={t} />}
    {dataset.state === 'available' && dataset.rows.length === 0 && <EmptyState title={t('analytics.no_data')} description={t('analytics.no_data_for_period')} />}
    {dataset.rows.length > 0 && <>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        <FinancialMetric label={t('analytics.financial_total_value')} value={counts.totalBookingCount.toLocaleString(language)} detail={t('analytics.total_bookings')} />
        <FinancialMetric label={t('analytics.financial_positive_count')} value={counts.positivePriceBookingCount.toLocaleString(language)} detail={t('analytics.financial_amount_basis')} />
        <FinancialMetric label={t('analytics.financial_zero_count')} value={counts.zeroPriceBookingCount.toLocaleString(language)} detail={t('analytics.zero_is_recorded')} />
        <FinancialMetric label={t('analytics.financial_missing_count')} value={counts.missingPriceBookingCount.toLocaleString(language)} detail={t('analytics.null_is_missing')} />
        <FinancialMetric label={t('analytics.financial_cancelled_count')} value={counts.cancelledBookingCount.toLocaleString(language)} detail={translatedOrRaw('cancelled', 'status', t)} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><TrendChart title={t('analytics.booking_arrivals')} points={trend} t={t} /><BarChart title={t('analytics.booking_status')} rows={statuses} language={language} t={t} /></div>
      <BookingsDetailsTable rows={dataset.rows} rooms={rooms} language={language} t={t} />
    </>}
  </AnalyticsPanel>;
};

const RequestsPanel: React.FC<{ dataset: AnalyticsDataset<{ id: string; category: GuestRequestCategory | null; status: GuestRequestStatus; priority: Priority | null; created_at: string }>; language: string; t: (key: string) => string }> = ({ dataset, language, t }) => {
  const categories = dataset.state === 'available' ? countBy(dataset.rows, (row) => row.category ?? 'unclassified', (key) => categoryLabel(key, t), [...new Set([...requestCategories, ...dataset.rows.map((row) => row.category ?? 'unclassified')])]) : [];
  const statuses = dataset.state === 'available' ? countBy(dataset.rows, (row) => row.status, (key) => translatedOrRaw(key, 'status', t), [...new Set([...requestStatuses, ...dataset.rows.map((row) => row.status)])]) : [];
  const priorityRows = dataset.state === 'available' ? countBy(dataset.rows, (row) => row.priority ?? 'unclassified', (key) => key === 'unclassified' ? t('analytics.unclassified') : translatedOrRaw(key, 'priority', t), [...new Set([...priorities, ...dataset.rows.map((row) => row.priority ?? 'unclassified')])]) : [];
  return <AnalyticsPanel title={t('analytics.requests')} description={t('analytics.request_basis')} state={dataset.state} error={dataset.error} empty={dataset.rows.length === 0} t={t}>
    {(dataset.validationRejectedCount ?? 0) > 0 && <ValidationNotice count={dataset.validationRejectedCount!} language={language} t={t} />}
    {dataset.rows.length > 0 && <div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><BarChart title={t('analytics.request_categories')} rows={categories} language={language} t={t} /><BarChart title={t('analytics.request_status')} rows={statuses} language={language} t={t} /><BarChart title={t('analytics.request_priority')} rows={priorityRows} language={language} t={t} /></div>}
  </AnalyticsPanel>;
};

const TasksPanel: React.FC<{ completed: AnalyticsDataset<CompletedTaskAnalyticsRow>; overdue: AnalyticsDataset<OverdueTaskAnalyticsRow>; departments: AnalyticsDataset<DepartmentAnalyticsRow>; range: DateRange; language: string; t: (key: string) => string }> = ({ completed, overdue, departments, range, language, t }) => {
  const points = completed.state === 'available' ? countSeries(completed.rows, (row) => row.completed_at, range, language) : [];
  const error = completed.state === 'error' ? completed.error : overdue.state === 'error' ? overdue.error : undefined;
  const state = error ? 'error' : 'available';
  const empty = completed.rows.length === 0 && overdue.rows.length === 0;
  return <AnalyticsPanel title={t('analytics.tasks')} description={t('analytics.task_basis')} state={state} error={error} empty={empty} t={t}>
    {((completed.validationRejectedCount ?? 0) + (overdue.validationRejectedCount ?? 0)) > 0 && <ValidationNotice count={(completed.validationRejectedCount ?? 0) + (overdue.validationRejectedCount ?? 0)} language={language} t={t} />}
    {!error && !empty && <div className="space-y-6"><div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><TrendChart title={t('analytics.completions_by_date')} points={points} t={t} /><div className="rounded-lg border border-border p-4"><p className="text-sm font-semibold text-text-main">{t('analytics.currently_overdue')}</p><p className="text-xs text-text-muted mt-1">{t('analytics.overdue_basis')}</p><p className="text-3xl font-bold text-danger mt-4">{overdue.rows.length.toLocaleString(language)}</p></div></div><DepartmentPerformance completed={completed} overdue={overdue} departments={departments} language={language} t={t} /></div>}
  </AnalyticsPanel>;
};

interface DepartmentPerformanceRow {
  id: string;
  name: string;
  completed: number;
  overdue: number;
  onTimePercent: number | null;
}

function getDepartmentPerformance(
  completed: CompletedTaskAnalyticsRow[],
  overdue: OverdueTaskAnalyticsRow[],
  departments: DepartmentAnalyticsRow[]
): DepartmentPerformanceRow[] {
  const names = new Map(departments.map((department) => [department.id, department.name]));
  const departmentIds = [...new Set([...completed.map((task) => task.department_id), ...overdue.map((task) => task.department_id)])];
  return departmentIds.map((departmentId) => {
    const completedRows = completed.filter((task) => task.department_id === departmentId);
    const withDueDate = completedRows.filter((task) => task.due_at && Number.isFinite(Date.parse(task.due_at)) && Number.isFinite(Date.parse(task.completed_at)));
    const onTime = withDueDate.filter((task) => Date.parse(task.completed_at) <= Date.parse(task.due_at!)).length;
    return {
      id: departmentId ?? 'unassigned',
      name: departmentId === null ? 'unassigned' : names.get(departmentId) ?? departmentId,
      completed: completedRows.length,
      overdue: overdue.filter((task) => task.department_id === departmentId).length,
      onTimePercent: withDueDate.length ? Math.round(onTime / withDueDate.length * 1000) / 10 : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

const DepartmentPerformance: React.FC<{
  completed: AnalyticsDataset<CompletedTaskAnalyticsRow>;
  overdue: AnalyticsDataset<OverdueTaskAnalyticsRow>;
  departments: AnalyticsDataset<DepartmentAnalyticsRow>;
  language: string;
  t: (key: string) => string;
}> = ({ completed, overdue, departments, language, t }) => {
  const error = departments.state === 'error' ? departments.error : undefined;
  if (error) return <div><h4 className="text-sm font-semibold text-text-main mb-2">{t('analytics.department_performance')}</h4><ErrorState title={t('analytics.section_error')} message={error} /></div>;
  const rows = getDepartmentPerformance(completed.rows, overdue.rows, departments.rows);
  if (!rows.length) return null;
  return <div>
    <h4 className="text-sm font-semibold text-text-main mb-1">{t('analytics.department_performance')}</h4>
    <p className="text-xs text-text-muted mb-3">{t('analytics.department_performance_basis')}</p>
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead className="bg-background"><tr>
          <th scope="col" className="px-4 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.department')}</th>
          <th scope="col" className="px-4 py-2 text-end text-xs font-semibold text-text-muted">{t('analytics.completed_tasks')}</th>
          <th scope="col" className="px-4 py-2 text-end text-xs font-semibold text-text-muted">{t('analytics.on_time_completion')}</th>
          <th scope="col" className="px-4 py-2 text-end text-xs font-semibold text-text-muted">{t('analytics.currently_overdue')}</th>
        </tr></thead>
        <tbody className="divide-y divide-border">{rows.map((row) => <tr key={row.id}>
          <td className="px-4 py-2.5 text-text-main">{row.name === 'unassigned' ? t('analytics.unassigned') : row.name}</td>
          <td className="px-4 py-2.5 text-end tabular-nums">{row.completed.toLocaleString(language)}</td>
          <td className="px-4 py-2.5 text-end tabular-nums">{row.onTimePercent === null ? '—' : `${row.onTimePercent.toLocaleString(language)}%`}</td>
          <td className="px-4 py-2.5 text-end tabular-nums">{row.overdue.toLocaleString(language)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
};

const FeedbackPanel: React.FC<{ dataset: AnalyticsDataset<FeedbackAnalyticsRow>; range: DateRange; language: string; t: (key: string) => string }> = ({ dataset, range, language, t }) => {
  const rows = dataset.rows;
  const validRatings = dataset.state === 'available' && rows.every((row) => Number.isInteger(row.rating) && row.rating >= 1 && row.rating <= 5);
  const ratings = dataset.state === 'available' ? countBy(rows, (row) => String(row.rating), (key) => `${key} / 5`, ['1', '2', '3', '4', '5']) : [];
  const sentimentRows = dataset.state === 'available' ? countBy(rows, (row) => row.sentiment ?? 'pending', (key) => sentimentLabel(key, t), [...new Set([...sentiments, ...rows.map((row) => row.sentiment ?? 'pending')])]) : [];
  const trend = dataset.state === 'available' && validRatings ? averageRatingSeries(rows, range, language) : [];
  const error = dataset.state === 'error' ? dataset.error : !validRatings && rows.length > 0 ? t('analytics.invalid_ratings') : undefined;
  const state = error ? 'error' : 'available';
  return <AnalyticsPanel title={t('analytics.feedback')} description={t('analytics.feedback_basis')} state={state} error={error} empty={rows.length === 0} t={t}>
    {(dataset.validationRejectedCount ?? 0) > 0 && <ValidationNotice count={dataset.validationRejectedCount!} language={language} t={t} />}
    {rows.length > 0 && validRatings && <div className="grid grid-cols-1 lg:grid-cols-2 gap-5"><TrendChart title={t('analytics.rating_trend')} points={trend} t={t} /><BarChart title={t('analytics.rating_distribution')} rows={ratings} language={language} t={t} /><BarChart title={t('analytics.sentiment')} rows={sentimentRows} language={language} t={t} /></div>}
  </AnalyticsPanel>;
};

const ValidationNotice: React.FC<{ count: number; language: string; t: (key: string) => string }> = ({ count, language, t }) => (
  <p role="note" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
    {t('analytics.invalid_rows_excluded')}: {count.toLocaleString(language)}
  </p>
);

const FinancialPanel: React.FC<{
  bookings: AnalyticsData['bookingFinancials'];
  rooms: AnalyticsData['roomPricing'];
  range: DateRange;
  language: string;
  t: (key: string) => string;
}> = ({ bookings, rooms, range, language, t }) => {
  const rows = bookings.state === 'available' ? bookings.rows : [];
  const roomRows = rooms.state === 'available' ? rooms.rows : [];
  const metrics = calculateFinancialAnalytics(rows, roomRows, bookingStatuses, rooms.state === 'available');
  return <div className="space-y-6">
    <section className="bg-surface rounded-xl border border-border p-5 shadow-sm min-w-0">
      <div className="mb-4"><h3 className="text-base font-bold text-text-main">{t('analytics.booking_financial_section')}</h3><p className="text-xs text-text-muted mt-1">{t('analytics.financial_basis')}</p></div>
      {bookings.state === 'error' ? <ErrorState title={t('analytics.section_error')} message={bookings.error} /> : <>
        {(bookings.validationRejectedCount ?? 0) > 0 && <ValidationNotice count={bookings.validationRejectedCount!} language={language} t={t} />}
        {!rows.length ? <EmptyState title={t('analytics.no_data')} description={t('analytics.financial_empty')} /> : <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
            <FinancialMetric label={t('analytics.financial_total_value')} value={metrics.totalBookingCount.toLocaleString(language)} detail={t('analytics.financial_total_basis')} />
            <FinancialMetric label={t('analytics.financial_positive_count')} value={metrics.positivePriceBookingCount.toLocaleString(language)} detail={t('analytics.financial_amount_basis')} />
            <FinancialMetric label={t('analytics.financial_zero_count')} value={metrics.zeroPriceBookingCount.toLocaleString(language)} detail={t('analytics.zero_is_recorded')} />
            <FinancialMetric label={t('analytics.financial_missing_count')} value={metrics.missingPriceBookingCount.toLocaleString(language)} detail={t('analytics.null_is_missing')} />
            <FinancialMetric label={t('analytics.financial_cancelled_count')} value={metrics.cancelledBookingCount.toLocaleString(language)} detail={translatedOrRaw('cancelled', 'status', t)} />
          </div>
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 mb-5">{t('analytics.financial_limitations')}</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-lg border border-border p-4"><TrendChart title={t('analytics.financial_trend')} points={sumSeries(rows, range, language)} t={t} /><p className="text-[11px] text-text-muted mt-2">{t('analytics.financial_trend_basis')}</p></div>
            <div className="rounded-lg border border-border p-4"><BarChart title={t('analytics.financial_by_status')} rows={metrics.bookingValueByStatus.map((row) => ({ ...row, label: translatedOrRaw(row.key, 'status', t) }))} language={language} t={t} /><p className="text-[11px] text-text-muted mt-2">{t('analytics.financial_status_basis')}</p></div>
          </div>
          <div className="mt-4"><QualityLine label={t('analytics.negative_booking_prices')} value={metrics.negativePriceCount} language={language} />
            {metrics.missingRoomLinkCount !== null && <QualityLine label={t('analytics.missing_room_links')} value={metrics.missingRoomLinkCount} language={language} />}
          </div>
        </>}
      </>}
    </section>

    <section className="bg-surface rounded-xl border border-border p-5 shadow-sm min-w-0">
      <div className="mb-4"><h3 className="text-base font-bold text-text-main">{t('analytics.current_room_price_section')}</h3><p className="text-xs text-text-muted mt-1">{t('analytics.current_room_price_basis')}</p></div>
      {rooms.state === 'error' ? <ErrorState title={t('analytics.section_error')} message={rooms.error} /> : <>
        {(rooms.validationRejectedCount ?? 0) > 0 && <ValidationNotice count={rooms.validationRejectedCount!} language={language} t={t} />}
        <QualityLine label={t('analytics.missing_room_prices')} value={metrics.missingRoomPriceCount ?? 0} language={language} />
        <QualityLine label={t('analytics.zero_room_prices')} value={metrics.zeroRoomPriceCount ?? 0} language={language} />
        <QualityLine label={t('analytics.invalid_room_prices')} value={metrics.invalidRoomPriceCount ?? 0} language={language} />
        {roomRows.length ? <CurrentRoomPricesTable rows={roomRows} language={language} t={t} /> : <EmptyState title={t('analytics.no_data')} description={t('analytics.rooms_empty')} />}
      </>}
    </section>
  </div>;
};

const FinancialMetric: React.FC<{ label: string; value: string; detail: string }> = ({ label, value, detail }) => (
  <article className="rounded-lg border border-border bg-background/50 p-4 min-w-0"><p className="text-xs font-semibold text-text-muted">{label}</p><p className="text-xl font-bold text-text-main mt-1 break-words tabular-nums">{value}</p><p className="text-[11px] text-text-muted mt-1">{detail}</p></article>
);

const BookingsDetailsTable: React.FC<{ rows: AnalyticsData['bookings']['rows']; rooms: AnalyticsData['roomPricing']; language: string; t: (key: string) => string }> = ({ rows, rooms, language, t }) => {
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const roomById = new Map((rooms.state === 'available' ? rooms.rows : []).map((room) => [room.id, room]));
  const dateLabel = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value).toLocaleDateString(language);
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(language);
  };

  return <section className="mt-5 rounded-lg border border-border p-4">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
      <h4 className="text-sm font-semibold text-text-main">{t('analytics.financial_details')}</h4>
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>{t('analytics.page_of')} {currentPage + 1} / {pageCount}</span>
        <button type="button" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={currentPage === 0} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.previous')}</button>
        <button type="button" onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))} disabled={currentPage >= pageCount - 1} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.next')}</button>
      </div>
    </div>
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="min-w-[780px] w-full divide-y divide-border text-sm">
        <thead className="bg-background"><tr>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.financial_booking_id')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.filter_room')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.current_status')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.financial_stay')}</th>
          <th scope="col" className="px-3 py-2 text-end text-xs font-semibold text-text-muted">{t('analytics.financial_amount')}</th>
        </tr></thead>
        <tbody className="divide-y divide-border">{visibleRows.map((row) => {
          const room = row.room_id ? roomById.get(row.room_id) : undefined;
          return <tr key={row.id}>
            <td className="px-3 py-2.5 font-mono text-xs text-text-main">{row.id}</td>
            <td className="px-3 py-2.5 text-text-main">{room ? `${room.room_number} · ${room.room_type}` : row.room_id ?? t('analytics.room_link_unavailable')}</td>
            <td className="px-3 py-2.5 text-text-main">{translatedOrRaw(row.status, 'status', t)}</td>
            <td className="px-3 py-2.5 text-text-main">{dateLabel(row.check_in)} – {dateLabel(row.check_out)}</td>
            <td className="px-3 py-2.5 text-end tabular-nums text-text-main">{row.total_price === null ? t('analytics.room_price_unavailable') : formatAmount(row.total_price, language)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
};

const FinancialBookingTable: React.FC<{ rows: FinancialBookingRow[]; language: string; t: (key: string) => string }> = ({ rows, language, t }) => {
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<'created_at' | 'status' | 'total_price'>('created_at');
  const pageSize = 10;
  const sorted = [...rows].sort((left, right) => {
    if (sort === 'total_price') return (right.total_price ?? Number.NEGATIVE_INFINITY) - (left.total_price ?? Number.NEGATIVE_INFINITY);
    return String(right[sort] ?? '').localeCompare(String(left[sort] ?? ''));
  });
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = sorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const toggleSort = (column: typeof sort) => {
    setSort(column);
    setPage(0);
  };
  const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString(language) : '—';

  return <section className="mt-5 rounded-lg border border-border p-4">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
      <h4 className="text-sm font-semibold text-text-main">{t('analytics.financial_details')}</h4>
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>{t('analytics.page_of')} {currentPage + 1} / {pageCount}</span>
        <button type="button" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={currentPage === 0} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.previous')}</button>
        <button type="button" onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))} disabled={currentPage >= pageCount - 1} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.next')}</button>
      </div>
    </div>
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="min-w-[760px] w-full divide-y divide-border text-sm">
        <thead className="bg-background"><tr>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.financial_booking_id')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted"><button type="button" onClick={() => toggleSort('status')}>{t('analytics.current_status')}</button></th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted"><button type="button" onClick={() => toggleSort('created_at')}>{t('analytics.financial_created')}</button></th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.financial_stay')}</th>
          <th scope="col" className="px-3 py-2 text-end text-xs font-semibold text-text-muted"><button type="button" onClick={() => toggleSort('total_price')}>{t('analytics.financial_amount')}</button></th>
        </tr></thead>
        <tbody className="divide-y divide-border">{visibleRows.map((row) => <tr key={row.id}>
          <td className="px-3 py-2.5 font-mono text-xs text-text-main">{row.id}</td>
          <td className="px-3 py-2.5 text-text-main">{translatedOrRaw(row.status, 'status', t)}</td>
          <td className="px-3 py-2.5 text-text-main">{dateLabel(row.created_at)}</td>
          <td className="px-3 py-2.5 text-text-main">{dateLabel(row.check_in)} – {dateLabel(row.check_out)}</td>
          <td className="px-3 py-2.5 text-end tabular-nums text-text-main">{row.total_price === null ? t('dashboard.unavailable') : formatAmount(row.total_price, language)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
};

const CurrentRoomPricesTable: React.FC<{ rows: AnalyticsData['roomPricing']['rows']; language: string; t: (key: string) => string }> = ({ rows, language, t }) => {
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return <div className="mt-4">
    <div className="flex justify-end items-center gap-2 mb-2 text-xs text-text-muted">
      <span>{t('analytics.page_of')} {currentPage + 1} / {pageCount}</span>
      <button type="button" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={currentPage === 0} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.previous')}</button>
      <button type="button" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} disabled={currentPage >= pageCount - 1} className="rounded border border-border px-2 py-1 disabled:opacity-40">{t('analytics.next')}</button>
    </div>
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="min-w-[640px] w-full divide-y divide-border text-sm">
        <thead className="bg-background"><tr>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.filter_room')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.filter_room_type')}</th>
          <th scope="col" className="px-3 py-2 text-start text-xs font-semibold text-text-muted">{t('analytics.current_status')}</th>
          <th scope="col" className="px-3 py-2 text-end text-xs font-semibold text-text-muted">{t('analytics.current_room_price_per_night')}</th>
        </tr></thead>
        <tbody className="divide-y divide-border">{visibleRows.map((room) => <tr key={room.id}>
          <td className="px-3 py-2.5 text-text-main">{room.room_number}</td>
          <td className="px-3 py-2.5 text-text-main">{room.room_type}</td>
          <td className="px-3 py-2.5 text-text-main">{translatedOrRaw(room.status, 'status', t)}</td>
          <td className="px-3 py-2.5 text-end tabular-nums text-text-main">{room.price_per_night === null ? t('analytics.room_price_unavailable') : formatAmount(room.price_per_night, language)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
};

const QualityLine: React.FC<{ label: string; value: number; language: string }> = ({ label, value, language }) => (
  <div className="flex items-start justify-between gap-3 py-1.5 border-b border-border/60 last:border-0"><span className="text-xs text-text-muted">{label}</span><span className={cn('text-xs font-semibold tabular-nums', value > 0 && 'text-amber-700')}>{value.toLocaleString(language)}</span></div>
);

const RoomHistoryNotice: React.FC<{ t: (key: string) => string }> = ({ t }) => (
  <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
    <div className="flex items-center gap-2"><CalendarDays className="w-5 h-5 text-text-muted" /><h3 className="text-base font-bold text-text-main">{t('analytics.room_occupancy')}</h3></div>
    <p className="text-sm text-text-muted mt-2">{t('analytics.room_occupancy_unavailable')}</p>
  </section>
);

const AnalyticsPanel: React.FC<{
  title: string;
  description: string;
  state: 'available' | 'error';
  error?: string;
  empty: boolean;
  t: (key: string) => string;
  children: React.ReactNode;
}> = ({ title, description, state, error, empty, t, children }) => (
  <section className="bg-surface rounded-xl border border-border p-5 shadow-sm min-w-0">
    <div className="mb-4"><h3 className="text-base font-bold text-text-main">{title}</h3><p className="text-xs text-text-muted mt-1">{description}</p></div>
    {state === 'error' ? <ErrorState title={t('analytics.section_error')} message={error} /> : empty ? <EmptyState title={t('analytics.no_data')} description={t('analytics.no_data_for_period')} /> : children}
  </section>
);

const BarChart: React.FC<{ title: string; rows: CountDatum[]; language: string; t: (key: string) => string }> = ({ title, rows, language, t }) => {
  const maximum = Math.max(1, ...rows.map((row) => row.value));
  return <div className="min-w-0"><h4 className="text-sm font-semibold text-text-main mb-3">{title}</h4><div role="img" aria-label={title} className="space-y-2.5">
    {rows.map((row) => <div key={row.key} className="grid grid-cols-[minmax(5rem,8rem)_1fr_auto] items-center gap-2 text-xs"><span className="text-text-muted truncate" title={row.label}>{row.label}</span><div className="h-2.5 bg-background rounded-full overflow-hidden"><div className="h-full bg-secondary rounded-full" style={{ width: `${row.value / maximum * 100}%` }} /></div><span className="font-semibold text-text-main tabular-nums">{row.value.toLocaleString(language)}</span></div>)}
    {!rows.length && <p className="text-xs text-text-muted">{t('analytics.no_data')}</p>}
  </div></div>;
};

const TrendChart: React.FC<{ title: string; points: TrendDatum[]; t: (key: string) => string }> = ({ title, points, t }) => {
  if (!points.length) return <div><h4 className="text-sm font-semibold text-text-main mb-3">{title}</h4><p className="text-xs text-text-muted">{t('analytics.no_data')}</p></div>;
  const width = 640;
  const height = 190;
  const left = 28;
  const right = 10;
  const top = 10;
  const bottom = 28;
  const max = Math.max(1, ...points.map((point) => point.value));
  const x = (index: number) => points.length === 1 ? width / 2 : left + index * (width - left - right) / (points.length - 1);
  const y = (value: number) => top + (max - value) / max * (height - top - bottom);
  const polyline = points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ');
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  return <div className="min-w-0"><h4 className="text-sm font-semibold text-text-main mb-2">{title}</h4>
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible" role="img" aria-label={title}>
      {[0, 0.5, 1].map((fraction) => { const gy = top + fraction * (height - top - bottom); return <line key={fraction} x1={left} y1={gy} x2={width - right} y2={gy} stroke="#E2E8F0" strokeWidth="1" />; })}
      {points.length > 1 && <polyline points={polyline} fill="none" stroke="#267C83" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
      {points.map((point, index) => <circle key={point.key} cx={x(index)} cy={y(point.value)} r="3.5" fill="#16324F"><title>{`${point.label}: ${point.value}`}</title></circle>)}
      {labelIndexes.map((index) => <text key={index} x={x(index)} y={height - 5} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fontSize="10" fill="#64748B">{points[index].label}</text>)}
      <text x={left - 4} y={top + 4} textAnchor="end" fontSize="10" fill="#64748B">{max}</text>
      <text x={left - 4} y={height - bottom + 3} textAnchor="end" fontSize="10" fill="#64748B">0</text>
    </svg>
  </div>;
};
