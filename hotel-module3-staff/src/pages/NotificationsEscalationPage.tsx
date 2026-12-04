import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ExternalLink,
  Flame,
  Check,
  RotateCw,
} from 'lucide-react';
import { StatusBadge } from '../components/shared/StatusBadge';
import { SlaBadge } from '../components/shared/SlaBadge';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingState } from '../components/shared/LoadingState';
import { ErrorState } from '../components/shared/ErrorState';
import { Pagination } from '../components/shared/Pagination';
import type {
  IntegrationHealthStatus,
  NotificationItem,
  TaskItem,
} from '../types/module3';
import {
  extractNotificationTaskRef,
  formatNotificationTimestamp,
  getLocalizedNotificationContent,
  isEscalationEngineNotification,
} from '../utils/notificationUtils';
import { clampPageNumber } from '../utils/urlState';

const NOTIF_PAGE_SIZE = 8;

export interface NotificationsEscalationPageProps {
  notifications: NotificationItem[];
  overdueTasks: TaskItem[];
  urgentTasks: TaskItem[];
  escalationStatus?: IntegrationHealthStatus;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onMarkAsRead: (notificationId: string) => Promise<void>;
  onMarkAllAsRead?: () => Promise<void>;
  onNotificationClick?: (notification: NotificationItem) => void;
  onViewTask: (task: TaskItem) => void;
  isAr?: boolean;
}

export const NotificationsEscalationPage: React.FC<NotificationsEscalationPageProps> = ({
  notifications,
  overdueTasks,
  urgentTasks,
  escalationStatus,
  isLoading = false,
  error = null,
  onRefresh,
  onMarkAsRead,
  onMarkAllAsRead,
  onNotificationClick,
  onViewTask,
  isAr = false,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const filteredNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        if (filter === 'unread') return !n.isRead;
        return true;
      }),
    [notifications, filter]
  );

  const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / NOTIF_PAGE_SIZE));
  const safePage = clampPageNumber(page, filteredNotifications.length, NOTIF_PAGE_SIZE);

  useEffect(() => {
    if (safePage !== page) setPage(safePage);
  }, [safePage, page]);

  const paginatedNotifications = useMemo(() => {
    const start = (safePage - 1) * NOTIF_PAGE_SIZE;
    return filteredNotifications.slice(start, start + NOTIF_PAGE_SIZE);
  }, [filteredNotifications, safePage]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const hasVerifiedEscalationEvidence = useMemo(
    () => notifications.some((n) => isEscalationEngineNotification(n)),
    [notifications]
  );

  const resolvedStatus: IntegrationHealthStatus =
    escalationStatus ?? (hasVerifiedEscalationEvidence ? 'verified' : 'configured');

  const handleMarkRead = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      setProcessingId(id);
      await onMarkAsRead(id);
    } finally {
      setProcessingId(null);
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        message={
          isAr
            ? 'جاري تحميل الإشعارات ومهام التصعيد...'
            : 'Loading notifications and escalation queues...'
        }
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        title={isAr ? 'تعذر تحميل الإشعارات' : 'Failed to load notifications'}
        message={error}
        onRetry={onRefresh}
      />
    );
  }

  const renderEscalationStatusBadge = () => {
    if (resolvedStatus === 'verified') {
      return (
        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]">
          {isAr ? 'تم التحقق من سجلات التصعيد' : 'Verified Escalation Activity'}
        </span>
      );
    }
    if (resolvedStatus === 'unconfigured' || resolvedStatus === 'error') {
      return (
        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] border border-[#FCA5A5]">
          {isAr ? 'غير مهيأ' : 'Unconfigured'}
        </span>
      );
    }
    return (
      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
        {isAr ? 'مهيأ (يفحص كل 15 دقيقة)' : 'Configured (15m Schedule)'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Honest Integration Status Banner: Escalation Workflow */}
      <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-[#16324F]">
                {isAr
                  ? 'محرك مراقبة وتصعيد الـ SLA التلقائي'
                  : 'Automated SLA Monitoring & Escalation Engine'}
              </h4>
              {renderEscalationStatusBadge()}
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              {isAr
                ? 'يفحص سير العمل HOTEL_M3_NOTIFICATIONS_ESCALATION المهام المتأخرة كل 15 دقيقة مع منع تكرار التنبيهات وإعادة الإسناد لمرة واحدة.'
                : 'Workflow HOTEL_M3_NOTIFICATIONS_ESCALATION checks overdue open tasks every 15m with idempotent alerts and one-time overdue reassignment.'}
            </p>
          </div>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#16324F] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث السجل' : 'Refresh'}</span>
          </button>
        )}
      </div>

      {/* Critical SLA Overdue & Urgent Tasks Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Overdue Tasks Alert Panel */}
        <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr ? 'مهام مفتوحة تجاوزت الـ SLA' : 'SLA Overdue Escalation Queue'}
              </h3>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626]">
              {overdueTasks.length} {isAr ? 'متأخرة' : 'overdue'}
            </span>
          </div>

          {overdueTasks.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#64748B]">
              <CheckCircle2 className="w-7 h-7 text-[#16A34A] mx-auto mb-1.5 opacity-80" />
              <span>
                {isAr
                  ? 'ممتاز! لا توجد أي مهام مفتوحة متأخرة حالياً.'
                  : 'Great! No open tasks currently past their SLA deadline.'}
              </span>
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {overdueTasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3 bg-[#FEF2F2] rounded-lg border border-[#FCA5A5] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#991B1B]">{t.taskNumber}</span>
                      <StatusBadge status={t.status} size="sm" locale={isAr ? 'ar' : 'en'} />
                      <StatusBadge status={t.priority} size="sm" locale={isAr ? 'ar' : 'en'} />
                    </div>
                    <p className="font-semibold text-[#16324F] truncate">
                      {isAr ? t.titleAr || t.title : t.title}
                    </p>
                    <SlaBadge
                      dueAt={t.dueAt}
                      createdAt={t.createdAt}
                      status={t.status}
                      isAr={isAr}
                      size="sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewTask(t)}
                    className="p-1.5 rounded-lg bg-white border border-[#FCA5A5] text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer shrink-0"
                    title={isAr ? 'عرض المهمة' : 'View Task'}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Urgent Tasks Queue Panel */}
        <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr
                  ? 'المهام ذات الأولوية العاجلة (Urgent Priority)'
                  : 'Urgent Priority Action Items'}
              </h3>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#D97706]">
              {urgentTasks.length} {isAr ? 'عاجل' : 'urgent'}
            </span>
          </div>

          {urgentTasks.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#64748B]">
              <span>
                {isAr
                  ? 'لا توجد مهام ذات أولوية قصوى مفتوحة حالياً.'
                  : 'No open urgent priority tasks at the moment.'}
              </span>
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {urgentTasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-mono font-bold text-[#16324F]">{t.taskNumber}</span>
                      <StatusBadge status={t.status} size="sm" locale={isAr ? 'ar' : 'en'} />
                      <StatusBadge status={t.priority} size="sm" locale={isAr ? 'ar' : 'en'} />
                    </div>
                    <p className="font-semibold text-[#16324F] truncate">
                      {isAr ? t.titleAr || t.title : t.title}
                    </p>
                    <span className="text-[11px] text-[#64748B]">
                      {t.departmentName}{' '}
                      {t.roomNumber
                        ? `• ${isAr ? `غرفة ${t.roomNumber}` : `Room ${t.roomNumber}`}`
                        : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewTask(t)}
                    className="p-1.5 rounded-lg bg-white border border-[#E2E8F0] text-[#16324F] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
                    title={isAr ? 'عرض المهمة' : 'View Task'}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Notifications List Section with Pagination */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#16324F] text-white flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr ? 'سجل الإشعارات والتنبيهات المباشرة' : 'Direct Staff Notifications'}
              </h3>
              <p className="text-xs text-[#64748B]">
                {isAr
                  ? 'اضغط على أي إشعار مرتبط بمهمة لفتح تفاصيلها وتحديد الإشعار كمقروء'
                  : 'Click any task notification to mark as read and open its referenced task'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E2E8F0] p-0.5 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  filter === 'all'
                    ? 'bg-white text-[#16324F] shadow-xs'
                    : 'text-[#64748B] hover:text-[#16324F]'
                }`}
              >
                {isAr ? 'الكل' : 'All'} ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilter('unread');
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  filter === 'unread'
                    ? 'bg-white text-[#16324F] shadow-xs'
                    : 'text-[#64748B] hover:text-[#16324F]'
                }`}
              >
                {isAr ? 'غير مقروءة' : 'Unread'} ({unreadCount})
              </button>
            </div>

            {onMarkAllAsRead && unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE] transition-colors cursor-pointer"
              >
                {isAr ? 'تحديد الكل كمقروء' : 'Mark all as read'}
              </button>
            )}
          </div>
        </div>

        {paginatedNotifications.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title={isAr ? 'لا توجد إشعارات' : 'No notifications'}
              description={
                filter === 'unread'
                  ? isAr
                    ? 'لقد قرأت جميع الإشعارات الواردة.'
                    : 'You have read all pending notifications.'
                  : isAr
                  ? 'لم يتم إرسال أي إشعارات لك حتى الآن.'
                  : 'No notification records exist for your account yet.'
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {paginatedNotifications.map((n) => {
              const localized = getLocalizedNotificationContent(n, isAr);
              const refInfo = extractNotificationTaskRef(n);

              return (
                <div
                  key={n.id}
                  onClick={() => onNotificationClick?.(n)}
                  role={onNotificationClick ? 'button' : undefined}
                  tabIndex={onNotificationClick ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (onNotificationClick && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onNotificationClick(n);
                    }
                  }}
                  className={`p-4 transition-colors flex items-start justify-between gap-4 ${
                    !n.isRead ? 'bg-[#EFF6FF]/35' : 'bg-white'
                  } ${onNotificationClick ? 'hover:bg-[#F8FAFC] cursor-pointer' : ''}`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        !n.isRead ? 'bg-[#2563EB]' : 'bg-transparent'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xs sm:text-sm font-bold text-[#16324F]">
                          {localized.title}
                        </h4>
                        {refInfo.hasTaskReference && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#267C83]">
                            <ExternalLink className="w-3 h-3" />
                            <span>{isAr ? 'فتح المهمة' : 'Open task'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                        {localized.message}
                      </p>
                      <span className="text-[10px] text-[#94A3B8] block mt-1.5">
                        {formatNotificationTimestamp(n.createdAt, isAr)}
                      </span>
                    </div>
                  </div>

                  {!n.isRead && (
                    <button
                      type="button"
                      disabled={processingId === n.id}
                      onClick={(e) => void handleMarkRead(e, n.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] bg-white border border-[#BFDBFE] px-2.5 py-1 rounded-lg hover:bg-[#EFF6FF] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تمت القراءة' : 'Mark Read'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredNotifications.length}
          pageSize={NOTIF_PAGE_SIZE}
          onPageChange={setPage}
          isAr={isAr}
        />
      </div>
    </div>
  );
};

export default NotificationsEscalationPage;
