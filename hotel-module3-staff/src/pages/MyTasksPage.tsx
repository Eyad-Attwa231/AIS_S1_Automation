import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  LayoutGrid,
  List,
  ArrowRight,
  ArrowLeft,
  User,
  Building2,
  GripVertical,
  Eye,
  EyeOff,
  Flame,
} from 'lucide-react';
import { StatusBadge } from '../components/shared/StatusBadge';
import { SlaBadge } from '../components/shared/SlaBadge';
import { DataTable } from '../components/shared/DataTable';
import type { Column } from '../components/shared/DataTable';
import { FilterBar } from '../components/shared/FilterBar';
import { SearchInput } from '../components/shared/SearchInput';
import { SelectField } from '../components/shared/SelectField';
import { Modal } from '../components/shared/Modal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { TaskDetailsDrawerContent } from '../components/tasks/TaskDetailsDrawerContent';
import type {
  Department,
  ShiftRecord,
  StaffMember,
  TaskItem,
} from '../types/module3';
import { TASK_STATUSES, TASK_PRIORITIES, TASK_STATUS_CONFIG } from '../types/task';
import type { TaskStatus } from '../types/task';
import {
  computeCompletedAtForTransition,
  getAllowedNextStatuses,
  isTaskOverdueOpen,
  isValidStatusTransition,
} from '../utils/taskLifecycle';
import {
  clampPageNumber,
  DEFAULT_TASKS_FILTER_STATE,
  type TasksUrlFilterState,
} from '../utils/urlState';

type TaskViewMode = 'table' | 'kanban';

const VIEW_MODE_STORAGE_KEY = 'hms_m3_tasks_view_mode';
const TABLE_PAGE_SIZE = 8;

const M2_CATEGORIES = [
  'housekeeping',
  'maintenance',
  'room_service',
  'complaint',
  'other',
] as const;

const SENTIMENT_OPTIONS = ['negative', 'neutral', 'positive'] as const;

const getSentimentBadgeClass = (sentiment: string): string => {
  const normalized = sentiment.toLowerCase();
  if (normalized === 'negative') {
    return 'bg-[#FEF2F2] text-[#DC2626] border-[#FCA5A5]';
  }
  if (normalized === 'positive') {
    return 'bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]';
  }
  return 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]';
};

export interface MyTasksPageProps {
  tasks: TaskItem[];
  onUpdateTaskStatus: (
    taskId: string,
    newStatus: TaskStatus,
    currentStatus?: TaskStatus,
    hasAssignee?: boolean
  ) => Promise<void>;
  onReassignTask?: (params: {
    taskId: string;
    employeeId: string;
    reason?: string;
    previousEmployeeId?: string | null;
  }) => Promise<{ success: boolean; isPendingIntegration?: boolean; error?: string }>;
  selectedTask?: TaskItem | null;
  onSelectTask: (task: TaskItem | null) => void;
  currentUser: StaffMember;
  userRole?: 'admin' | 'employee' | 'guest' | null;
  isAdmin?: boolean;
  departments?: Department[];
  employeeWorkloads?: Array<{
    employee: StaffMember;
    activeTasksCount: number;
    workloadScore?: number;
  }>;
  shifts?: ShiftRecord[];
  staffList?: StaffMember[];
  filters?: TasksUrlFilterState;
  onFiltersChange?: (patch: Partial<TasksUrlFilterState>) => void;
  nowMs?: number;
  isAr?: boolean;
}

export const MyTasksPage: React.FC<MyTasksPageProps> = ({
  tasks,
  onUpdateTaskStatus,
  onReassignTask,
  selectedTask,
  onSelectTask,
  currentUser,
  userRole = 'employee',
  isAdmin = false,
  departments = [],
  employeeWorkloads = [],
  shifts = [],
  staffList = [],
  filters,
  onFiltersChange,
  nowMs,
  isAr = false,
}) => {
  // Support both URL-controlled filter state (from App.tsx) and standalone local state (for unit tests)
  const [localFilters, setLocalFilters] = useState<TasksUrlFilterState>(() => {
    let savedView: TaskViewMode = 'table';
    try {
      const raw = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (raw === 'kanban' || raw === 'table') savedView = raw;
    } catch {
      // Ignore storage read errors
    }
    return { ...DEFAULT_TASKS_FILTER_STATE, viewMode: savedView };
  });

  const activeFilters = filters ?? localFilters;

  const updateFilters = (patch: Partial<TasksUrlFilterState>) => {
    if (patch.viewMode) {
      try {
        localStorage.setItem(VIEW_MODE_STORAGE_KEY, patch.viewMode);
      } catch {
        // Ignore storage write errors
      }
    }
    if (onFiltersChange) {
      onFiltersChange(patch);
    } else {
      setLocalFilters((prev) => ({ ...prev, ...patch }));
    }
  };

  // Optimistic task overrides for instant Kanban drag-and-drop & rollback
  const [optimisticMap, setOptimisticMap] = useState<
    Record<string, { status: TaskStatus; completedAt: string | null }>
  >({});
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const [cancelDialogTask, setCancelDialogTask] = useState<TaskItem | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const referenceNow = nowMs ?? Date.now();
  const isOffDutyEmployee = !isAdmin && currentUser.isActive === false;

  // Merge optimistic transitions onto tasks
  const effectiveTasks = useMemo(
    () =>
      tasks.map((t) => {
        const override = optimisticMap[t.id];
        if (!override) return t;
        return {
          ...t,
          status: override.status,
          completedAt: override.completedAt,
          isOverdue: isTaskOverdueOpen(t.dueAt, override.status, referenceNow),
        };
      }),
    [tasks, optimisticMap, referenceNow]
  );

  // Clear resolved optimistic entries whenever canonical tasks sync
  useEffect(() => {
    setOptimisticMap((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const t of tasks) {
        if (next[t.id] && next[t.id].status === t.status) {
          delete next[t.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tasks]);

  // Role scoping: Admin sees all; Staff see only tasks assigned to them
  const scopedTasks = useMemo(
    () =>
      isAdmin
        ? effectiveTasks
        : effectiveTasks.filter(
            (t) =>
              t.assignedEmployeeId === currentUser.id ||
              t.assignedTo?.id === currentUser.id ||
              (currentUser.profileId && t.assignedTo?.profileId === currentUser.profileId)
          ),
    [isAdmin, effectiveTasks, currentUser]
  );

  // Unified filter predicate shared across Table & Kanban
  const filteredTasks = useMemo(() => {
    const q = activeFilters.search.trim().toLowerCase();

    return scopedTasks.filter((task) => {
      const matchesSearch =
        !q ||
        task.title.toLowerCase().includes(q) ||
        task.taskNumber.toLowerCase().includes(q) ||
        (task.roomNumber && task.roomNumber.toLowerCase().includes(q)) ||
        task.description.toLowerCase().includes(q);

      const matchesStatus =
        activeFilters.status === 'ALL' ? true : task.status === activeFilters.status;

      const matchesPriority =
        activeFilters.priority === 'ALL' ? true : task.priority === activeFilters.priority;

      const matchesDept =
        activeFilters.departmentId === 'ALL'
          ? true
          : task.departmentId === activeFilters.departmentId;

      const matchesCategory =
        activeFilters.category === 'ALL'
          ? true
          : (task.requestCategory || '').toLowerCase() === activeFilters.category.toLowerCase();

      const matchesSentiment =
        activeFilters.sentiment === 'ALL'
          ? true
          : (task.sentiment || '').toLowerCase() === activeFilters.sentiment.toLowerCase();

      const matchesOverdue = activeFilters.overdueOnly
        ? isTaskOverdueOpen(task.dueAt, task.status, referenceNow)
        : true;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesPriority &&
        matchesDept &&
        matchesCategory &&
        matchesSentiment &&
        matchesOverdue
      );
    });
  }, [scopedTasks, activeFilters, referenceNow]);

  // Pagination calculation & clamping
  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / TABLE_PAGE_SIZE));
  const clampedPage = clampPageNumber(
    activeFilters.tablePage,
    filteredTasks.length,
    TABLE_PAGE_SIZE
  );

  useEffect(() => {
    if (clampedPage !== activeFilters.tablePage) {
      updateFilters({ tablePage: clampedPage });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clampedPage, activeFilters.tablePage]);

  const paginatedTasks = useMemo(() => {
    const start = (clampedPage - 1) * TABLE_PAGE_SIZE;
    return filteredTasks.slice(start, start + TABLE_PAGE_SIZE);
  }, [filteredTasks, clampedPage]);

  const executeTransitionWithOptimisticRollback = async (
    task: TaskItem,
    nextStatus: TaskStatus
  ) => {
    if (isOffDutyEmployee) {
      setUpdateError(
        isAr
          ? 'حسابك محدد حالياً كـ (خارج الخدمة) من قبل المشرف؛ لا يمكنك تحديث حالات المهام أثناء الإيقاف.'
          : 'Your account is currently marked Off Duty by an administrator; task status updates are disabled while off duty.'
      );
      return;
    }

    if (nextStatus === 'cancelled') {
      setCancelDialogTask(task);
      return;
    }

    const hasAssignee = Boolean(task.assignedEmployeeId);
    if (!isValidStatusTransition(task.status, nextStatus, { isAdmin, hasAssignee })) {
      setUpdateError(
        isAr
          ? `لا يمكن نقل المهمة مباشرة من ${task.status} إلى ${nextStatus}.`
          : `Transition from '${task.status}' to '${nextStatus}' is not allowed.`
      );
      return;
    }

    const nextCompletedAt = computeCompletedAtForTransition(nextStatus);
    setUpdateError(null);
    setUpdatingTaskId(task.id);
    setIsUpdating(true);

    // Optimistic update
    setOptimisticMap((prev) => ({
      ...prev,
      [task.id]: { status: nextStatus, completedAt: nextCompletedAt },
    }));

    if (selectedTask?.id === task.id) {
      onSelectTask({
        ...selectedTask,
        status: nextStatus,
        completedAt: nextCompletedAt,
      });
    }

    try {
      await onUpdateTaskStatus(task.id, nextStatus, task.status, hasAssignee);
    } catch (err: unknown) {
      // Rollback optimistic update
      setOptimisticMap((prev) => {
        const copy = { ...prev };
        delete copy[task.id];
        return copy;
      });
      if (selectedTask?.id === task.id) {
        onSelectTask(task);
      }
      const msg = err instanceof Error ? err.message : String(err);
      setUpdateError(msg);
    } finally {
      setUpdatingTaskId(null);
      setIsUpdating(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelDialogTask || isUpdating) return;
    setUpdateError(null);
    setIsUpdating(true);
    setOptimisticMap((prev) => ({
      ...prev,
      [cancelDialogTask.id]: { status: 'cancelled', completedAt: null },
    }));

    try {
      await onUpdateTaskStatus(
        cancelDialogTask.id,
        'cancelled',
        cancelDialogTask.status,
        Boolean(cancelDialogTask.assignedEmployeeId)
      );
      if (selectedTask?.id === cancelDialogTask.id) {
        onSelectTask({ ...selectedTask, status: 'cancelled', completedAt: null });
      }
      setCancelDialogTask(null);
    } catch (err: unknown) {
      setOptimisticMap((prev) => {
        const copy = { ...prev };
        delete copy[cancelDialogTask.id];
        return copy;
      });
      const msg = err instanceof Error ? err.message : String(err);
      setUpdateError(msg);
    } finally {
      setIsUpdating(false);
    }
  };

  // Kanban columns (4 core + optional Cancelled column)
  const visibleKanbanStatuses: TaskStatus[] = useMemo(() => {
    const base: TaskStatus[] = ['pending', 'assigned', 'in_progress', 'completed'];
    if (activeFilters.showCancelledColumn || activeFilters.status === 'cancelled') {
      base.push('cancelled');
    }
    return base;
  }, [activeFilters.showCancelledColumn, activeFilters.status]);

  const draggedTask = useMemo(
    () => (draggedTaskId ? scopedTasks.find((t) => t.id === draggedTaskId) ?? null : null),
    [draggedTaskId, scopedTasks]
  );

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
      header: isAr ? 'المهمة والموقع' : 'Title & Location',
      render: (t) => (
        <div>
          <div className="font-semibold text-xs text-[#263445]">
            {isAr ? t.titleAr || t.title : t.title}
          </div>
          <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-1.5 mt-0.5">
            <span>{t.departmentName}</span>
            {t.assignedTo?.name && (
              <span className="text-[#267C83] font-medium">• {t.assignedTo.name}</span>
            )}
            {t.roomNumber && (
              <span className="font-bold text-[#16324F]">
                • {isAr ? `غرفة ${t.roomNumber}` : `Room ${t.roomNumber}`}
              </span>
            )}
            {t.requestCategory && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE] text-[10px] font-semibold">
                M2: {t.requestCategory}
              </span>
            )}
            {t.sentiment && (
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getSentimentBadgeClass(
                  t.sentiment
                )}`}
              >
                {t.sentiment}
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
      header: isAr ? 'الحالة الحالية' : 'Status',
      render: (t) => (
        <div className="flex flex-col gap-1 items-start">
          <StatusBadge status={t.status} locale={isAr ? 'ar' : 'en'} size="sm" />
          {isTaskOverdueOpen(t.dueAt, t.status, referenceNow) && (
            <span className="text-[10px] text-[#DC2626] font-bold">
              {isAr ? 'متأخرة عن وقت الـ SLA' : 'Overdue SLA'}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'dueAt',
      header: isAr ? 'موعد الاستحقاق' : 'SLA & Due Time',
      render: (t) =>
        t.dueAt ? (
          <div className="flex flex-col gap-1 items-start">
            <div className="text-xs text-[#64748B] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>
                {new Date(t.dueAt).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <SlaBadge
              dueAt={t.dueAt}
              createdAt={t.createdAt}
              status={t.status}
              isAr={isAr}
            />
          </div>
        ) : (
          <span className="text-xs text-[#94A3B8]">
            {isAr ? 'بدون مهلة' : 'No deadline'}
          </span>
        ),
    },
    {
      key: 'actions',
      header: isAr ? 'إجراءات' : 'Actions',
      align: 'end',
      render: (t) => (
        <button
          type="button"
          onClick={() => onSelectTask(t)}
          className="text-xs font-semibold text-[#16324F] hover:bg-[#16324F] hover:text-white px-3 py-1.5 rounded-lg border border-[#E2E8F0] transition-colors cursor-pointer"
        >
          {isAr ? 'التفاصيل والحالة' : 'Details & Status'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Search and Comprehensive Filters Bar */}
      <FilterBar
        onReset={() =>
          updateFilters({
            search: '',
            status: 'ALL',
            priority: 'ALL',
            departmentId: 'ALL',
            category: 'ALL',
            sentiment: 'ALL',
            overdueOnly: false,
            tablePage: 1,
          })
        }
        resetLabel={isAr ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
      >
        <SearchInput
          value={activeFilters.search}
          onChange={(val) => updateFilters({ search: val, tablePage: 1 })}
          placeholder={
            isAr
              ? 'بحث برقم المهمة أو الغرفة أو العنوان...'
              : 'Search task #, room, or title...'
          }
          className="w-60 sm:w-64"
        />

        <SelectField
          value={activeFilters.status}
          onChange={(val) => updateFilters({ status: val, tablePage: 1 })}
          options={[
            { value: 'ALL', label: isAr ? 'كل الحالات' : 'All Statuses' },
            ...TASK_STATUSES.map((st) => ({
              value: st,
              label: isAr ? TASK_STATUS_CONFIG[st].labelAr : TASK_STATUS_CONFIG[st].labelEn,
            })),
          ]}
          className="w-36"
        />

        <SelectField
          value={activeFilters.priority}
          onChange={(val) => updateFilters({ priority: val, tablePage: 1 })}
          options={[
            { value: 'ALL', label: isAr ? 'كل الأولويات' : 'All Priorities' },
            ...TASK_PRIORITIES.map((pr) => ({ value: pr, label: pr })),
          ]}
          className="w-36"
        />

        {departments.length > 0 && (
          <SelectField
            value={activeFilters.departmentId}
            onChange={(val) => updateFilters({ departmentId: val, tablePage: 1 })}
            options={[
              { value: 'ALL', label: isAr ? 'كل الأقسام' : 'All Departments' },
              ...departments.map((d) => ({ value: d.id, label: d.name })),
            ]}
            className="w-40"
          />
        )}

        <SelectField
          value={activeFilters.category}
          onChange={(val) => updateFilters({ category: val, tablePage: 1 })}
          options={[
            { value: 'ALL', label: isAr ? 'كل تصنيفات M2' : 'All M2 Categories' },
            ...M2_CATEGORIES.map((c) => ({ value: c, label: `M2: ${c}` })),
          ]}
          className="w-40"
        />

        <SelectField
          value={activeFilters.sentiment}
          onChange={(val) => updateFilters({ sentiment: val, tablePage: 1 })}
          options={[
            { value: 'ALL', label: isAr ? 'كل المشاعر' : 'All Sentiments' },
            ...SENTIMENT_OPTIONS.map((s) => ({ value: s, label: s })),
          ]}
          className="w-36"
        />

        <button
          type="button"
          aria-pressed={activeFilters.overdueOnly}
          onClick={() =>
            updateFilters({ overdueOnly: !activeFilters.overdueOnly, tablePage: 1 })
          }
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            activeFilters.overdueOnly
              ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]'
              : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#16324F]'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>{isAr ? 'المتأخرة فقط' : 'Overdue Only'}</span>
        </button>
      </FilterBar>

      {/* View Toggle, Cancelled Column Toggle & Scope Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
          <span className="font-semibold text-[#16324F]">
            {filteredTasks.length}{' '}
            {isAr ? 'مهمة مطابقة' : filteredTasks.length === 1 ? 'matching task' : 'matching tasks'}
          </span>
          <span>•</span>
          <span>
            {isAdmin
              ? isAr
                ? 'نطاق المشرف: جميع المهام'
                : 'Admin Scope: All hotel tasks'
              : isAr
              ? 'نطاق الموظف: مهامك المسندة فقط'
              : 'Staff Scope: Assigned to you'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.viewMode === 'kanban' && (
            <button
              type="button"
              onClick={() =>
                updateFilters({ showCancelledColumn: !activeFilters.showCancelledColumn })
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                activeFilters.showCancelledColumn
                  ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626]'
                  : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#16324F]'
              }`}
            >
              {activeFilters.showCancelledColumn ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>
                {isAr
                  ? activeFilters.showCancelledColumn
                    ? 'إخفاء الملغية'
                    : 'إظهار عمود الملغية'
                  : activeFilters.showCancelledColumn
                  ? 'Hide Cancelled'
                  : 'Show Cancelled'}
              </span>
            </button>
          )}

          <div
            role="group"
            aria-label={isAr ? 'تبديل طريقة العرض' : 'View mode toggle'}
            className="inline-flex items-center bg-white p-1 rounded-xl border border-[#E2E8F0] shadow-xs"
          >
            <button
              type="button"
              onClick={() => updateFilters({ viewMode: 'table' })}
              aria-pressed={activeFilters.viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeFilters.viewMode === 'table'
                  ? 'bg-[#16324F] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#16324F] hover:bg-[#F8FAFC]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{isAr ? 'عرض الجدول' : 'Table View'}</span>
            </button>

            <button
              type="button"
              onClick={() => updateFilters({ viewMode: 'kanban' })}
              aria-pressed={activeFilters.viewMode === 'kanban'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeFilters.viewMode === 'kanban'
                  ? 'bg-[#16324F] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#16324F] hover:bg-[#F8FAFC]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{isAr ? 'عرض كانبان' : 'Kanban View'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Off-Duty Employee Notice */}
      {isOffDutyEmployee && (
        <div
          role="status"
          className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-xs text-[#92400E] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>
            {isAr
              ? 'حسابك محدد حالياً كـ (خارج الخدمة) بواسطة المشرف. تحديث حالات المهام معطل حتى العودة للخدمة.'
              : 'Your account is currently marked Off Duty by an administrator. Task status updates are disabled while off duty.'}
          </span>
        </div>
      )}

      {/* Inline error banner for board stage transitions */}
      {updateError && !selectedTask && (
        <div
          role="alert"
          className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl text-xs text-[#DC2626] flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{updateError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUpdateError(null)}
            className="underline text-[11px] font-semibold cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Dismiss'}
          </button>
        </div>
      )}

      {activeFilters.viewMode === 'table' ? (
        <DataTable
          columns={columns}
          data={paginatedTasks}
          keyExtractor={(t) => t.id}
          currentPage={clampedPage}
          totalPages={totalPages}
          totalItems={filteredTasks.length}
          pageSize={TABLE_PAGE_SIZE}
          onPageChange={(page) => updateFilters({ tablePage: page })}
          isAr={isAr}
          emptyTitle={isAr ? 'لا توجد مهام مطابقة' : 'No tasks match your filters'}
          emptyDescription={
            isAr
              ? 'لا توجد مهام مسندة لك حالياً أو تطابق شروط الفلترة.'
              : 'No tasks currently assigned to you or matching current filter criteria.'
          }
        />
      ) : (
        /* Drag-and-Drop + Keyboard Accessible Kanban Board */
        <div
          className={`grid grid-cols-1 md:grid-cols-2 ${
            visibleKanbanStatuses.length >= 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'
          } gap-4 items-start`}
        >
          {visibleKanbanStatuses.map((colStatus) => {
            const statusMeta = TASK_STATUS_CONFIG[colStatus];
            const columnTasks = filteredTasks.filter((t) => t.status === colStatus);

            const isValidDropTarget =
              draggedTask !== null &&
              draggedTask.status !== colStatus &&
              isValidStatusTransition(draggedTask.status, colStatus, {
                isAdmin,
                hasAssignee: Boolean(draggedTask.assignedEmployeeId),
              });

            const isHighlighted = dragOverColumn === colStatus && isValidDropTarget;

            return (
              <div
                key={colStatus}
                data-testid={`kanban-column-${colStatus}`}
                onDragOver={(e) => {
                  if (isValidDropTarget) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverColumn !== colStatus) {
                      setDragOverColumn(colStatus);
                    }
                  }
                }}
                onDragLeave={() => {
                  if (dragOverColumn === colStatus) setDragOverColumn(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverColumn(null);
                  const droppedId = e.dataTransfer.getData('text/plain') || draggedTaskId;
                  setDraggedTaskId(null);
                  if (!droppedId) return;
                  const taskObj = scopedTasks.find((t) => t.id === droppedId);
                  if (taskObj && taskObj.status !== colStatus) {
                    void executeTransitionWithOptimisticRollback(taskObj, colStatus);
                  }
                }}
                className={`bg-[#F8FAFC] rounded-xl border flex flex-col min-h-[280px] transition-all ${
                  isHighlighted
                    ? 'border-[#267C83] ring-2 ring-[#267C83]/30 bg-[#F0FDFA]/50'
                    : 'border-[#E2E8F0]'
                }`}
              >
                {/* Column Header */}
                <div className="px-3.5 py-3 bg-white rounded-t-xl border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: statusMeta.dotColor }}
                      aria-hidden="true"
                    />
                    <h3 className="text-xs font-bold text-[#16324F] truncate">
                      {isAr ? statusMeta.labelAr : statusMeta.labelEn}
                    </h3>
                  </div>

                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0"
                    style={{
                      backgroundColor: statusMeta.bgColor,
                      color: statusMeta.textColor,
                      borderColor: statusMeta.borderColor,
                    }}
                  >
                    {columnTasks.length}
                  </span>
                </div>

                {/* Column Cards */}
                <div className="p-3 space-y-3 flex-1">
                  {columnTasks.length === 0 ? (
                    <div className="h-32 rounded-lg border border-dashed border-[#CBD5E1] flex items-center justify-center p-4 text-center text-xs text-[#94A3B8]">
                      {isHighlighted
                        ? isAr
                          ? 'أفلت المهمة هنا لتحديث حالتها'
                          : 'Drop card here to update status'
                        : isAr
                        ? 'لا توجد مهام في هذه المرحلة'
                        : 'No tasks in this stage'}
                    </div>
                  ) : (
                    columnTasks.map((task) => {
                      const isCardUpdating = updatingTaskId === task.id;
                      const assigneeName =
                        task.assignedTo?.name || (isAr ? 'غير مسند' : 'Unassigned');

                      const allowedMoves = getAllowedNextStatuses(task.status, {
                        isAdmin,
                        hasAssignee: Boolean(task.assignedEmployeeId),
                      }).filter((st) => st !== 'cancelled');

                      const primaryForward = allowedMoves[0] ?? null;
                      const secondaryBackward =
                        allowedMoves.length > 1 ? allowedMoves[1] : null;

                      return (
                        <div
                          key={task.id}
                          draggable={!isCardUpdating && !isUpdating && !isOffDutyEmployee}
                          onDragStart={(e) => {
                            setDraggedTaskId(task.id);
                            e.dataTransfer.setData('text/plain', task.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverColumn(null);
                          }}
                          className={`bg-white rounded-xl border border-[#E2E8F0] p-3.5 shadow-xs hover:border-[#CBD5E1] hover:shadow-sm transition-all space-y-3 ${
                            draggedTaskId === task.id ? 'opacity-50' : ''
                          }`}
                        >
                          {/* Top Meta Strip */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1 min-w-0">
                              <GripVertical
                                className="w-3.5 h-3.5 text-[#CBD5E1] cursor-grab shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-mono text-[11px] font-bold text-[#16324F]">
                                {task.taskNumber}
                              </span>
                              {task.roomNumber && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#16324F]">
                                  {isAr ? `غرفة ${task.roomNumber}` : `Rm ${task.roomNumber}`}
                                </span>
                              )}
                            </div>

                            <StatusBadge
                              status={task.priority}
                              locale={isAr ? 'ar' : 'en'}
                              size="sm"
                            />
                          </div>

                          {/* Task Title */}
                          <button
                            type="button"
                            onClick={() => onSelectTask(task)}
                            className="text-start w-full group cursor-pointer"
                          >
                            <h4 className="text-xs font-bold text-[#263445] group-hover:text-[#267C83] transition-colors line-clamp-2">
                              {isAr ? task.titleAr || task.title : task.title}
                            </h4>
                          </button>

                          {/* Module 2 Classification & Sentiment Badges */}
                          {(task.requestCategory || task.sentiment) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {task.requestCategory && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE] text-[10px] font-semibold">
                                  M2: {task.requestCategory}
                                </span>
                              )}
                              {task.sentiment && (
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getSentimentBadgeClass(
                                    task.sentiment
                                  )}`}
                                >
                                  {task.sentiment}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Department & Assignee */}
                          <div className="space-y-1.5 text-[11px] text-[#64748B]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Building2 className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                              <span className="truncate">{task.departmentName}</span>
                            </div>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <User className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                              <span className="truncate font-medium text-[#263445]">
                                {assigneeName}
                              </span>
                            </div>
                          </div>

                          {/* SLA Badge */}
                          {task.dueAt && (
                            <SlaBadge
                              dueAt={task.dueAt}
                              createdAt={task.createdAt}
                              status={task.status}
                              isAr={isAr}
                              size="sm"
                            />
                          )}

                          {/* Keyboard-Accessible Transition Buttons + Details */}
                          <div className="pt-2.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-1.5">
                            {primaryForward ? (
                              <button
                                type="button"
                                disabled={isCardUpdating || isUpdating || isOffDutyEmployee}
                                onClick={() =>
                                  void executeTransitionWithOptimisticRollback(
                                    task,
                                    primaryForward
                                  )
                                }
                                className="flex-1 min-w-[110px] px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#93C5FD] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1"
                              >
                                {task.status === 'completed' ? (
                                  <ArrowLeft className="w-3 h-3 rtl:rotate-180 shrink-0" />
                                ) : null}
                                <span className="truncate">
                                  {task.status === 'completed'
                                    ? isAr
                                      ? 'إعادة فتح'
                                      : 'Reopen'
                                    : isAr
                                    ? `نقل: ${TASK_STATUS_CONFIG[primaryForward].labelAr}`
                                    : `Move: ${TASK_STATUS_CONFIG[primaryForward].labelEn}`}
                                </span>
                                {task.status !== 'completed' ? (
                                  <ArrowRight className="w-3 h-3 rtl:rotate-180 shrink-0" />
                                ) : null}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B]">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isAr
                                    ? TASK_STATUS_CONFIG[task.status].labelAr
                                    : TASK_STATUS_CONFIG[task.status].labelEn}
                                </span>
                              </span>
                            )}

                            {secondaryBackward && (
                              <button
                                type="button"
                                disabled={isCardUpdating || isUpdating || isOffDutyEmployee}
                                onClick={() =>
                                  void executeTransitionWithOptimisticRollback(
                                    task,
                                    secondaryBackward
                                  )
                                }
                                title={
                                  isAr
                                    ? `إرجاع إلى ${TASK_STATUS_CONFIG[secondaryBackward].labelAr}`
                                    : `Step back to ${TASK_STATUS_CONFIG[secondaryBackward].labelEn}`
                                }
                                aria-label={
                                  isAr
                                    ? `إرجاع المهمة ${task.taskNumber} إلى ${TASK_STATUS_CONFIG[secondaryBackward].labelAr}`
                                    : `Move ${task.taskNumber} back to ${TASK_STATUS_CONFIG[secondaryBackward].labelEn}`
                                }
                                className="px-2 py-1.5 text-[11px] font-semibold rounded-lg border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-50"
                              >
                                <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onSelectTask(task)}
                              className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#16324F] hover:bg-[#F8FAFC] transition-colors cursor-pointer shrink-0"
                            >
                              {isAr ? 'التفاصيل' : 'Details'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Task Details, Reassign, Internal Notes & Audit Trail Modal */}
      {selectedTask && (
        <Modal
          isOpen={!!selectedTask}
          onClose={() => {
            onSelectTask(null);
            setUpdateError(null);
          }}
          title={`${isAr ? 'تفاصيل المهمة' : 'Task Details'} • ${selectedTask.taskNumber}`}
          subtitle={`${selectedTask.departmentName} • ${
            selectedTask.sourceModule || 'Hotel Operations'
          }`}
          maxWidth="lg"
          footer={
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-[#64748B]">
                {isAr
                  ? 'دورة الحياة الرسمية: Pending/Assigned ➔ In Progress ➔ Completed (مع دعم إعادة الفتح والتدقيق)'
                  : 'Lifecycle: Pending/Assigned ➔ In Progress ➔ Completed (Reopen & Audit Supported)'}
              </span>

              <button
                type="button"
                onClick={() => {
                  onSelectTask(null);
                  setUpdateError(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          }
        >
          <TaskDetailsDrawerContent
            task={selectedTask}
            currentUser={currentUser}
            userRole={userRole}
            isAdmin={isAdmin}
            isAr={isAr}
            isUpdating={isUpdating}
            updateError={updateError}
            employeeWorkloads={employeeWorkloads}
            shifts={shifts}
            staffList={staffList}
            onStatusChange={(nextStatus) =>
              executeTransitionWithOptimisticRollback(selectedTask, nextStatus)
            }
            onReassignTask={onReassignTask}
          />
        </Modal>
      )}

      {/* Confirmation Dialog for Destructive Action (Cancel Task) */}
      <ConfirmDialog
        isOpen={!!cancelDialogTask}
        onClose={() => setCancelDialogTask(null)}
        onConfirm={handleConfirmCancel}
        title={isAr ? 'إلغاء المهمة' : 'Cancel Task Confirmation'}
        message={
          isAr
            ? `هل أنت متأكد من رغبتك في إلغاء المهمة (${cancelDialogTask?.taskNumber})؟ سيتم تحديث حالتها في قاعدة البيانات إلى cancelled وتوثيق الحدث في سجل التدقيق.`
            : `Are you sure you want to cancel task (${cancelDialogTask?.taskNumber})? This sets its status to cancelled and logs the event in the audit trail.`
        }
        confirmLabel={isAr ? 'تأكيد الإلغاء' : 'Confirm Cancellation'}
        cancelLabel={isAr ? 'تراجع' : 'Keep Active'}
        isDestructive={true}
        isLoading={isUpdating}
      />
    </div>
  );
};

export default MyTasksPage;
