import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  Zap,
  TrendingUp,
  ArrowRight,
  Flame,
  XCircle,
  Layers,
} from 'lucide-react';
import { StatCard } from '../components/shared/StatCard';
import { StatusBadge } from '../components/shared/StatusBadge';
import { SlaBadge } from '../components/shared/SlaBadge';
import { DataTable } from '../components/shared/DataTable';
import type { Column } from '../components/shared/DataTable';
import { OperationalAnalyticsSection } from '../components/analytics/OperationalAnalyticsSection';
import type {
  Department,
  NotificationItem,
  ShiftRecord,
  StaffMember,
  TaskItem,
  TaskLifecycleEvent,
} from '../types/module3';
import { isTaskOverdueOpen } from '../utils/taskLifecycle';
import { clampPageNumber } from '../utils/urlState';

const RECENT_PAGE_SIZE = 6;

export interface StaffDashboardPageProps {
  currentUser: StaffMember;
  tasks: TaskItem[];
  notifications: NotificationItem[];
  departments?: Department[];
  staffList?: StaffMember[];
  shifts?: ShiftRecord[];
  auditEvents?: TaskLifecycleEvent[];
  onViewTask: (task: TaskItem) => void;
  onNavigateToTasks: () => void;
  onViewDelayedTasks?: () => void;
  onNavigateToNotifications?: () => void;
  isAdmin?: boolean;
  isAr?: boolean;
}

export const StaffDashboardPage: React.FC<StaffDashboardPageProps> = ({
  currentUser,
  tasks,
  notifications,
  departments = [],
  staffList = [],
  shifts = [],
  auditEvents = [],
  onViewTask,
  onNavigateToTasks,
  onViewDelayedTasks,
  onNavigateToNotifications,
  isAdmin = false,
  isAr = false,
}) => {
  const [referenceNow, setReferenceNow] = useState<number>(() => Date.now());
  const [recentPage, setRecentPage] = useState<number>(1);

  // Recompute time-sensitive overdue metrics automatically every 15s without requiring Realtime events
  useEffect(() => {
    const intervalId = setInterval(() => {
      setReferenceNow(Date.now());
    }, 15_000);
    return () => clearInterval(intervalId);
  }, []);

  const scopedTasks = useMemo(
    () =>
      isAdmin
        ? tasks
        : tasks.filter(
            (t) =>
              t.assignedEmployeeId === currentUser.id ||
              t.assignedTo?.id === currentUser.id ||
              (currentUser.profileId && t.assignedTo?.profileId === currentUser.profileId)
          ),
    [isAdmin, tasks, currentUser]
  );

  const totalCount = scopedTasks.length;
  const pendingCount = scopedTasks.filter((t) => t.status === 'pending').length;
  const assignedCount = scopedTasks.filter((t) => t.status === 'assigned').length;
  const inProgressCount = scopedTasks.filter((t) => t.status === 'in_progress').length;
  const completedCount = scopedTasks.filter((t) => t.status === 'completed').length;
  const cancelledCount = scopedTasks.filter((t) => t.status === 'cancelled').length;
  const overdueCount = scopedTasks.filter((t) =>
    isTaskOverdueOpen(t.dueAt, t.status, referenceNow)
  ).length;

  const unreadNotifsCount = notifications.filter((n) => !n.isRead).length;
  const completionRate =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const totalRecentPages = Math.max(1, Math.ceil(scopedTasks.length / RECENT_PAGE_SIZE));
  const safeRecentPage = clampPageNumber(recentPage, scopedTasks.length, RECENT_PAGE_SIZE);

  useEffect(() => {
    if (safeRecentPage !== recentPage) setRecentPage(safeRecentPage);
  }, [safeRecentPage, recentPage]);

  const recentTasks = useMemo(() => {
    const start = (safeRecentPage - 1) * RECENT_PAGE_SIZE;
    return scopedTasks.slice(start, start + RECENT_PAGE_SIZE);
  }, [scopedTasks, safeRecentPage]);

  const columns: Column<TaskItem>[] = [
    {
      key: 'taskNumber',
      header: isAr ? 'رقم المهمة' : 'Task #',
      render: (t) => (
        <span className="font-mono text-xs font-bold text-[#16324F]">
          {t.taskNumber}
        </span>
      ),
    },
    {
      key: 'title',
      header: isAr ? 'تفاصيل المهمة' : 'Task Details',
      render: (t) => (
        <div>
          <div className="font-semibold text-xs text-[#263445]">
            {isAr ? t.titleAr || t.title : t.title}
          </div>
          <div className="text-[11px] text-[#64748B] flex items-center gap-2 mt-0.5">
            <span>{t.departmentName}</span>
            {t.roomNumber && (
              <span className="font-semibold text-[#16324F]">
                • {isAr ? `غرفة ${t.roomNumber}` : `Room ${t.roomNumber}`}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'priority',
      header: isAr ? 'الأولوية' : 'Priority',
      render: (t) => <StatusBadge status={t.priority} locale={isAr ? 'ar' : 'en'} size="sm" />,
    },
    {
      key: 'status',
      header: isAr ? 'الحالة' : 'Status',
      render: (t) => <StatusBadge status={t.status} locale={isAr ? 'ar' : 'en'} size="sm" />,
    },
    {
      key: 'sla',
      header: isAr ? 'مهلة الـ SLA' : 'SLA',
      render: (t) =>
        t.dueAt ? (
          <SlaBadge
            dueAt={t.dueAt}
            createdAt={t.createdAt}
            status={t.status}
            isAr={isAr}
          />
        ) : (
          <span className="text-xs text-[#94A3B8]">—</span>
        ),
    },
    {
      key: 'actions',
      header: isAr ? 'إجراء' : 'Action',
      align: 'end',
      render: (t) => (
        <button
          type="button"
          onClick={() => onViewTask(t)}
          className="text-xs font-semibold text-[#267C83] hover:text-[#16324F] px-2.5 py-1 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
        >
          {isAr ? 'عرض وتحديث' : 'View & Update'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* SLA Alert Banner if overdue open tasks exist */}
      {overdueCount > 0 && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[#991B1B]">
                {isAr
                  ? `تنبيه تأخير: يوجد ${overdueCount} مهمة مفتوحة تجاوزت مهلة الـ SLA!`
                  : `SLA Alert: ${overdueCount} open task(s) currently past SLA deadline!`}
              </h4>
              <p className="text-xs text-[#B91C1C] mt-0.5">
                {isAr
                  ? 'اضغط لعرض المهام المتأخرة مباشرة مع تفعيل فلتر المتأخرات تلقائياً.'
                  : 'Click View Delayed to open My Tasks filtered directly to overdue open items.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onViewDelayedTasks || onNavigateToTasks}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#DC2626] text-white hover:bg-[#B91C1C] transition-colors shrink-0 cursor-pointer"
          >
            {isAr ? 'عرض المهام المتأخرة' : 'View Delayed'}
          </button>
        </div>
      )}

      {/* Real Stat Cards Grid covering all M3 contract states */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          title={isAr ? 'إجمالي المهام' : 'Total Tasks'}
          value={totalCount}
          subtitle={isAr ? 'في نطاق صلاحيتك' : 'In your scope'}
          icon={<Layers className="w-4 h-4" />}
          accentColor="#16324F"
        />

        <StatCard
          title={isAr ? 'قيد الانتظار' : 'Pending'}
          value={pendingCount}
          subtitle={isAr ? 'في انتظار الإسناد' : 'Awaiting assignment'}
          icon={<Clock className="w-4 h-4" />}
          accentColor="#D97706"
        />

        <StatCard
          title={isAr ? 'تم الإسناد' : 'Assigned'}
          value={assignedCount}
          subtitle={isAr ? 'جاهزة للبدء' : 'Ready to start'}
          icon={<Zap className="w-4 h-4" />}
          accentColor="#2563EB"
        />

        <StatCard
          title={isAr ? 'قيد التنفيذ' : 'In Progress'}
          value={inProgressCount}
          subtitle={isAr ? 'جاري العمل عليها' : 'Currently active'}
          icon={<Flame className="w-4 h-4" />}
          accentColor="#1D4ED8"
        />

        <StatCard
          title={isAr ? 'المكتملة' : 'Completed'}
          value={completedCount}
          subtitle={isAr ? 'تم إنجازها بنجاح' : 'Successfully done'}
          icon={<CheckCircle2 className="w-4 h-4" />}
          accentColor="#16A34A"
        />

        <StatCard
          title={isAr ? 'الملغية' : 'Cancelled'}
          value={cancelledCount}
          subtitle={isAr ? 'تم إلغاؤها' : 'Cancelled tasks'}
          icon={<XCircle className="w-4 h-4" />}
          accentColor="#DC2626"
        />
      </div>

      {/* Staff Activity & Summary Card */}
      <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#267C83]/10 text-[#267C83] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr ? 'ملخص النشاط وحالة الحساب' : 'Staff Activity & Scope Summary'}
              </h3>
              <p className="text-xs text-[#64748B]">
                {isAr
                  ? `الحساب: ${currentUser.name} (${currentUser.role}) • القسم: ${
                      currentUser.departmentName || 'General'
                    }`
                  : `Logged in as: ${currentUser.name} (${currentUser.role}) • Department: ${
                      currentUser.departmentName || 'General'
                    }`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unreadNotifsCount > 0 && onNavigateToNotifications && (
              <button
                type="button"
                onClick={onNavigateToNotifications}
                className="text-xs font-semibold px-2.5 py-1 bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE] rounded-full transition-colors cursor-pointer"
              >
                {unreadNotifsCount} {isAr ? 'إشعار غير مقروء' : 'unread notifications'}
              </button>
            )}

            <span className="text-xs font-semibold px-2.5 py-1 bg-[#F1F5F9] text-[#16324F] rounded-full">
              {isAr ? `نسبة الإنجاز: ${completionRate}%` : `Completion: ${completionRate}%`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
          <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
            <span className="text-xs text-[#64748B] block mb-1">
              {isAr ? 'المهام المسندة النشطة' : 'Active Assigned Tasks'}
            </span>
            <span className="text-xl font-bold text-[#16324F]">
              {assignedCount + inProgressCount}
            </span>
            <span className="text-[10px] text-[#2563EB] block mt-0.5">
              Assigned + In Progress
            </span>
          </div>

          <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
            <span className="text-xs text-[#64748B] block mb-1">
              {isAr ? 'المهام المفتوحة المتأخرة' : 'Overdue Open Tasks'}
            </span>
            <span
              className={`text-xl font-bold ${
                overdueCount > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
              }`}
            >
              {overdueCount}
            </span>
            <span className="text-[10px] text-[#64748B] block mt-0.5">
              due_at &lt;= now() (open only)
            </span>
          </div>

          <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
            <span className="text-xs text-[#64748B] block mb-1">
              {isAr ? 'إجمالي المنجز بنجاح' : 'Resolved & Completed'}
            </span>
            <span className="text-xl font-bold text-[#16A34A]">
              {completedCount}
            </span>
            <span className="text-[10px] text-[#16A34A] block mt-0.5">
              {isAr ? 'completed_at موثق' : 'completed_at stamped'}
            </span>
          </div>
        </div>
      </div>

      {/* Admin Operational Analytics Charts */}
      {isAdmin && (
        <OperationalAnalyticsSection
          tasks={tasks}
          departments={departments}
          staffList={staffList}
          shifts={shifts}
          auditEvents={auditEvents}
          nowMs={referenceNow}
          isAr={isAr}
        />
      )}

      {/* Recent Task Activity Section (Paginated) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#16324F]">
            {isAr ? 'آخر النشاطات والمهام' : 'Recent Task Activity'}
          </h3>
          <button
            type="button"
            onClick={onNavigateToTasks}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#267C83] hover:text-[#16324F] transition-colors cursor-pointer"
          >
            <span>{isAr ? 'عرض كافة المهام' : 'View all tasks'}</span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>

        <DataTable
          columns={columns}
          data={recentTasks}
          keyExtractor={(t) => t.id}
          currentPage={safeRecentPage}
          totalPages={totalRecentPages}
          totalItems={scopedTasks.length}
          pageSize={RECENT_PAGE_SIZE}
          onPageChange={setRecentPage}
          isAr={isAr}
          emptyTitle={isAr ? 'لا توجد مهام مسجلة' : 'No tasks found'}
          emptyDescription={
            isAr
              ? 'لا توجد مهام في نطاقك حالياً.'
              : 'No tasks currently exist in your authorized scope.'
          }
        />
      </div>
    </div>
  );
};

export default StaffDashboardPage;
