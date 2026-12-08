import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, LockKeyhole, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { DataTable, type Column } from '../components/shared/DataTable';
import { FilterBar } from '../components/shared/FilterBar';
import { SearchInput } from '../components/shared/SearchInput';
import { SelectField, type SelectOption } from '../components/shared/SelectField';
import { fetchDailyReportNotifications, markDailyReportNotificationRead, type DailyReportNotification } from '../services/dailyReportsService';

type ReadFilter = 'all' | 'unread' | 'read';

export const DailyReportsPage: React.FC = () => {
  const { user, isAdmin, openLoginModal } = useAuth();
  const { t, language } = useLanguage();
  const [notifications, setNotifications] = useState<DailyReportNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [search, setSearch] = useState('');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [page, setPage] = useState(1);

  const loadNotifications = useCallback(async () => {
    if (!isAdmin || !user?.id) return;
    setLoading(true);
    setError(null);
    try {
      setNotifications(await fetchDailyReportNotifications(user.id));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, user?.id]);

  useEffect(() => { void loadNotifications(); }, [loadNotifications]);

  const filteredNotifications = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return notifications.filter((notification) => {
      if (readFilter === 'read' && !notification.is_read) return false;
      if (readFilter === 'unread' && notification.is_read) return false;
      if (!query) return true;
      return [notification.title, notification.message, notification.created_at]
        .some((value) => value.toLocaleLowerCase().includes(query));
    });
  }, [notifications, readFilter, search]);

  const markAsRead = async (notification: DailyReportNotification) => {
    if (!isAdmin || !user?.id || notification.is_read || markingId) return;
    setMarkingId(notification.id);
    setActionFeedback(null);
    try {
      await markDailyReportNotificationRead(notification.id, user.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, is_read: true } : item));
      setActionFeedback({ kind: 'success', message: t('daily_reports.mark_success') });
    } catch (markError) {
      setActionFeedback({
        kind: 'error',
        message: `${t('daily_reports.mark_error')} ${markError instanceof Error ? markError.message : String(markError)}`,
      });
    } finally {
      setMarkingId(null);
    }
  };

  const formatDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  const columns: Column<DailyReportNotification>[] = [
    {
      key: 'created_at',
      header: t('daily_reports.date'),
      render: (notification) => <time dateTime={notification.created_at} className="text-sm text-text-muted">{formatDate(notification.created_at)}</time>,
    },
    {
      key: 'message',
      header: t('daily_reports.report'),
      className: 'whitespace-normal min-w-[18rem] max-w-3xl',
      render: (notification) => <div className="min-w-0"><p className="font-semibold text-text-main">{notification.title}</p><p className="text-sm text-text-muted mt-1 whitespace-pre-wrap break-words">{notification.message}</p></div>,
    },
    {
      key: 'is_read',
      header: t('daily_reports.status'),
      render: (notification) => <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-medium ${notification.is_read ? 'bg-background border-border text-text-muted' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
        {notification.is_read ? t('daily_reports.read') : t('daily_reports.unread')}
      </span>,
    },
    {
      key: 'actions',
      header: t('daily_reports.actions'),
      headerClassName: 'text-end',
      className: 'text-end',
      render: (notification) => notification.is_read
        ? <span className="text-xs text-text-muted">—</span>
        : <button type="button" onClick={() => void markAsRead(notification)} disabled={markingId !== null} className="px-3 py-1.5 rounded-md bg-primary text-white text-xs font-semibold hover:bg-primary-hover disabled:opacity-50">
          {markingId === notification.id ? t('state.loading') : t('daily_reports.mark_read')}
        </button>,
    },
  ];

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / pageSize));
  const pageNotifications = filteredNotifications.slice((page - 1) * pageSize, page * pageSize);
  const readOptions: SelectOption[] = [
    { value: 'all', label: t('daily_reports.all_statuses') },
    { value: 'unread', label: t('daily_reports.unread') },
    { value: 'read', label: t('daily_reports.read') },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">notifications</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">title = 'Daily Report'</span>
          </div>
          <h2 className="text-xl font-bold text-text-main">{t('nav.daily_reports')}</h2>
          <p className="text-sm text-text-muted mt-1">{t('daily_reports.subtitle')}</p>
        </div>
        {isAdmin && <button type="button" onClick={() => void loadNotifications()} disabled={loading} aria-label={t('action.refresh')} className="p-2 rounded-lg border border-border text-text-muted hover:text-primary hover:bg-background disabled:opacity-50 self-start sm:self-auto">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>}
      </div>

      {!isAdmin ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900">
          <div className="flex items-start gap-3"><LockKeyhole className="w-5 h-5 mt-0.5 shrink-0" /><div><h3 className="font-semibold">{t('daily_reports.admin_required')}</h3><p className="text-sm mt-1">{t('daily_reports.permission_detail')}</p><button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button></div></div>
        </div>
      ) : <>
        {actionFeedback && <div role={actionFeedback.kind === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${actionFeedback.kind === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{actionFeedback.message}</div>}
        <FilterBar>
          <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t('daily_reports.search')} />
          <SelectField aria-label={t('daily_reports.status_filter')} value={readFilter} onChange={(event) => { setReadFilter(event.target.value as ReadFilter); setPage(1); }} options={readOptions} className="min-w-[11rem]" />
        </FilterBar>

        {notifications.length === 0 && !loading && !error ? (
          <div className="bg-surface rounded-xl border border-border p-8 shadow-sm">
            <div className="py-4"><div className="mx-auto mb-3 w-14 h-14 rounded-full bg-secondary/10 flex items-center justify-center text-secondary"><Bell className="w-7 h-7" /></div><h3 className="text-center font-semibold text-text-main">{t('daily_reports.empty_title')}</h3><p className="text-center text-sm text-text-muted mt-1">{t('daily_reports.empty_detail')}</p></div>
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={pageNotifications}
            keyExtractor={(notification) => notification.id}
            isLoading={loading}
            error={error}
            onRetry={() => void loadNotifications()}
            emptyTitle={t('daily_reports.no_matches')}
            emptyDescription={t('daily_reports.no_matches_detail')}
            currentPage={filteredNotifications.length ? page : undefined}
            totalPages={filteredNotifications.length > pageSize ? totalPages : undefined}
            onPageChange={setPage}
          />
        )}
        {!loading && !error && notifications.length > 0 && <p className="text-xs text-text-muted text-end">{t('daily_reports.showing')} {pageNotifications.length.toLocaleString(language)} {t('employees.of')} {filteredNotifications.length.toLocaleString(language)}</p>}
      </>}
    </div>
  );
};
