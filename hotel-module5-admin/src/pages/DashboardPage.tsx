import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Activity,
  BedDouble,
  Building2,
  CalendarDays,
  ClipboardList,
  Hotel,
  LockKeyhole,
  MessageSquare,
  RefreshCw,
  Star,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingState } from '../components/shared/LoadingState';
import { StatusBadge } from '../components/shared/StatusBadge';
import { cn } from '../lib/utils';
import {
  fetchDashboardData,
  type DashboardData,
  type DashboardMetric,
  type RecentRecord,
} from '../services/dashboardService';
import type { RoomStatus } from '../types/database';

const roomStatuses: RoomStatus[] = [
  'available', 'occupied', 'dirty', 'cleaning', 'ready', 'maintenance',
];

export const DashboardPage: React.FC = () => {
  const { isAdmin, openLoginModal } = useAuth();
  const { t, language } = useLanguage();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    try {
      setData(await fetchDashboardData(isAdmin));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);

  const formatValue = (value: number | null) => value === null ? null : value.toLocaleString(language);

  if (loading && !data) {
    return <LoadingState message={t('dashboard.loading')} />;
  }
  if (!data) return null;
  const occupancy = getOccupancy(data.rooms.total, data.rooms.byStatus.occupied);

  const cards: Array<{
    key: string;
    label: string;
    metric: DashboardMetric;
    icon: React.ReactNode;
    detail?: string;
    emptyLabel?: string;
    suffix?: string;
  }> = [
    { key: 'rooms', label: t('kpi.total_rooms'), metric: data.rooms.total, icon: <Hotel className="w-5 h-5" />, detail: t('dashboard.room_inventory') },
    { key: 'occupancy', label: t('kpi.occupancy_rate'), metric: occupancy, icon: <BedDouble className="w-5 h-5" />, detail: t('dashboard.occupancy_rate_detail'), suffix: '%' },
    { key: 'bookings', label: t('kpi.pending_bookings'), metric: data.bookings.pending, icon: <CalendarDays className="w-5 h-5" />, detail: data.bookings.total.state === 'available' ? `${formatValue(data.bookings.total.value)} ${t('dashboard.total_bookings')}` : undefined },
    { key: 'open_tasks', label: t('kpi.open_tasks'), metric: data.tasks.open, icon: <ClipboardList className="w-5 h-5" />, detail: t('dashboard.open_tasks_detail') },
    { key: 'overdue_tasks', label: t('kpi.overdue_tasks'), metric: data.tasks.overdue, icon: <AlertTriangle className="w-5 h-5" />, detail: t('dashboard.overdue_tasks_detail') },
    { key: 'requests', label: t('kpi.open_requests'), metric: data.requests.open, icon: <MessageSquare className="w-5 h-5" />, detail: data.requests.new.state === 'available' ? `${formatValue(data.requests.new.value)} ${t('dashboard.new_requests')}` : undefined },
    { key: 'rating', label: t('kpi.avg_rating'), metric: data.feedback.average, icon: <Star className="w-5 h-5" />, detail: data.feedback.count.state === 'available' ? `${formatValue(data.feedback.count.value)} ${t('dashboard.feedback_responses')}` : undefined, emptyLabel: t('kpi.no_ratings'), suffix: ' / 5' },
    { key: 'employees', label: t('kpi.active_employees'), metric: data.employees.active, icon: <Users className="w-5 h-5" />, detail: t('dashboard.active_employee_detail') },
    { key: 'departments', label: t('kpi.departments'), metric: data.departments.total, icon: <Building2 className="w-5 h-5" />, detail: t('dashboard.departments_detail') },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">Module 5</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />{t('dashboard.live_data')}
            </span>
          </div>
          <h2 className="text-xl font-bold text-text-main">{t('dashboard.title')}</h2>
          <p className="text-sm text-text-muted mt-1">{t('dashboard.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-text-muted hidden sm:block">{t('dashboard.last_updated')}: {data.fetchedAt.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}</span>
          <button type="button" onClick={() => void load(true)} disabled={refreshing} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background text-sm font-semibold text-text-main hover:bg-border/50 disabled:opacity-60">
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />{t('dashboard.refresh')}
          </button>
        </div>
      </div>

      {!isAdmin && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
          <LockKeyhole className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="flex-1">{t('dashboard.preview_restricted')}</div>
          <button type="button" onClick={openLoginModal} className="font-semibold underline underline-offset-2">{t('dashboard.sign_in')}</button>
        </div>
      )}

      <section aria-label={t('dashboard.key_metrics')} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {cards.map((card) => (
          <MetricCard key={card.key} label={card.label} metric={card.metric} icon={card.icon} detail={card.detail} emptyLabel={card.emptyLabel} suffix={card.suffix} onSignIn={openLoginModal} t={t} formatValue={formatValue} />
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <RoomStatusOverview data={data} t={t} formatValue={formatValue} onSignIn={openLoginModal} />
        <RecentRecords data={data} t={t} language={language} onSignIn={openLoginModal} />
      </div>
    </div>
  );
};

function getOccupancy(total: DashboardMetric, occupied: DashboardMetric): DashboardMetric {
  if (total.state !== 'available') return total;
  if (occupied.state !== 'available') return occupied;
  if (total.value === 0) return { value: null, state: 'available' };
  return { value: Math.round(((occupied.value ?? 0) / total.value!) * 1000) / 10, state: 'available' };
}

interface MetricCardProps {
  label: string;
  metric: DashboardMetric;
  icon: React.ReactNode;
  detail?: string;
  emptyLabel?: string;
  suffix?: string;
  onSignIn: () => void;
  t: (key: string) => string;
  formatValue: (value: number | null) => string | null;
}

const MetricCard: React.FC<MetricCardProps> = ({ label, metric, icon, detail, emptyLabel, suffix, onSignIn, t, formatValue }) => {
  const displayValue = metric.state !== 'available'
    ? metric.state === 'restricted' ? t('dashboard.admin_required') : t('dashboard.unavailable')
    : metric.value === null ? (emptyLabel ?? t('dashboard.not_applicable')) : `${formatValue(metric.value)}${suffix ?? ''}`;
  return (
    <article className="bg-surface rounded-xl border border-border p-5 shadow-sm min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">{label}</p>
          <p className={cn('text-2xl font-bold mt-2 leading-tight break-words', metric.state === 'error' ? 'text-danger text-base' : 'text-text-main')}>
            {displayValue}
          </p>
        </div>
        <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-primary/5 text-primary shrink-0">{icon}</div>
      </div>
      {metric.state === 'available' && detail && <p className="text-xs text-text-muted mt-2">{detail}</p>}
      {metric.state === 'restricted' && <button type="button" onClick={onSignIn} className="text-xs font-semibold text-secondary hover:text-primary underline underline-offset-2 mt-2">{t('dashboard.sign_in_to_view')}</button>}
      {metric.state === 'error' && metric.error && <p title={metric.error} className="text-xs text-danger mt-2 break-words">{metric.error}</p>}
    </article>
  );
};

interface SectionProps {
  data: DashboardData;
  t: (key: string) => string;
  formatValue: (value: number | null) => string | null;
  onSignIn: () => void;
}

const RoomStatusOverview: React.FC<SectionProps> = ({ data, t, formatValue, onSignIn }) => {
  const roomCount = data.rooms.total;
  const errorStatus = roomStatuses.find((status) => data.rooms.byStatus[status].state === 'error');
  const hasError = roomCount.state === 'error' || errorStatus !== undefined;
  const restricted = roomCount.state === 'restricted' || roomStatuses.some((status) => data.rooms.byStatus[status].state === 'restricted');
  return (
    <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
      <h3 className="text-base font-bold text-text-main">{t('dashboard.room_status')}</h3>
      <p className="text-xs text-text-muted mt-1">{t('dashboard.room_status_detail')}</p>
      {hasError ? <p className="text-sm text-danger mt-4">{t('dashboard.unavailable')}: {roomCount.error ?? (errorStatus ? data.rooms.byStatus[errorStatus].error : '')}</p> : restricted ? <RestrictedNotice t={t} onSignIn={onSignIn} /> : roomCount.value === 0 ? <EmptyState title={t('dashboard.no_rooms')} description={t('dashboard.no_rooms_detail')} className="mt-4" /> : (
        <div className="space-y-3 mt-5">
          {roomStatuses.map((status) => {
            const metric = data.rooms.byStatus[status];
            const count = metric.value ?? 0;
            const percent = roomCount.value ? Math.min(100, count / roomCount.value * 100) : 0;
            return (
              <div key={status}>
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <StatusBadge status={status} />
                  <span className="text-xs font-semibold text-text-main">{formatValue(count)}</span>
                </div>
                <div className="h-2 rounded-full bg-background overflow-hidden"><div className={cn('h-full rounded-full', statusColor(status))} style={{ width: `${percent}%` }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

function statusColor(status: RoomStatus): string {
  const colors: Record<RoomStatus, string> = {
    available: 'bg-green-500', occupied: 'bg-primary', dirty: 'bg-amber-700',
    cleaning: 'bg-blue-500', ready: 'bg-green-400', maintenance: 'bg-red-500',
  };
  return colors[status];
}

const RecentRecords: React.FC<{
  data: DashboardData;
  t: (key: string) => string;
  language: string;
  onSignIn: () => void;
}> = ({ data, t, language, onSignIn }) => (
  <section className="bg-surface rounded-xl border border-border p-5 shadow-sm">
    <h3 className="text-base font-bold text-text-main">{t('dashboard.recent_records')}</h3>
    <p className="text-xs text-text-muted mt-1">{t('dashboard.recent_records_detail')}</p>
    {data.recentRecords.state === 'restricted' ? <RestrictedNotice t={t} onSignIn={onSignIn} /> : data.recentRecords.state === 'error' ? <p className="text-sm text-danger mt-4">{t('dashboard.unavailable')}: {data.recentRecords.error}</p> : data.recentRecords.items.length === 0 ? <EmptyState title={t('dashboard.no_recent_records')} description={t('dashboard.no_recent_records_detail')} className="mt-4" /> : (
      <ul className="divide-y divide-border mt-3">
        {data.recentRecords.items.map((item) => <RecentRecordRow key={`${item.kind}-${item.id}`} item={item} t={t} language={language} />)}
      </ul>
    )}
  </section>
);

const RecentRecordRow: React.FC<{ item: RecentRecord; t: (key: string) => string; language: string }> = ({ item, t, language }) => {
  const kindLabel = t(`activity.${item.kind}`);
  return (
    <li className="py-3 flex items-center justify-between gap-3">
      <div className="min-w-0 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-background text-secondary flex items-center justify-center shrink-0"><Activity className="w-4 h-4" /></div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-main truncate">{item.title ? `${kindLabel}: ${item.title}` : kindLabel}</p>
          <p className="text-xs text-text-muted">{new Date(item.createdAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</p>
        </div>
      </div>
      <StatusBadge status={item.status} className="shrink-0" />
    </li>
  );
};

const RestrictedNotice: React.FC<{ t: (key: string) => string; onSignIn: () => void }> = ({ t, onSignIn }) => (
  <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
    <div className="flex items-center gap-2"><LockKeyhole className="w-4 h-4 shrink-0" />{t('dashboard.admin_required')}</div>
    <button type="button" onClick={onSignIn} className="mt-2 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button>
  </div>
);
