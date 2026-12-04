import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  UserCheck,
  Check,
  Clock,
  Layers,
  AlertCircle,
  Users,
  Plus,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { DataTable } from '../components/shared/DataTable';
import type { Column } from '../components/shared/DataTable';
import { Modal } from '../components/shared/Modal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { FormInput } from '../components/shared/FormInput';
import { SelectField } from '../components/shared/SelectField';
import { StatusBadge } from '../components/shared/StatusBadge';
import { SlaBadge } from '../components/shared/SlaBadge';
import { LoadingState } from '../components/shared/LoadingState';
import { ErrorState } from '../components/shared/ErrorState';
import {
  isAdminBrowserTaskCreateEnabled,
  taskService,
} from '../services/taskService';
import type { TaskPriority } from '../types/task';
import type {
  BulkAssignResponse,
  Department,
  IntegrationHealthStatus,
  ShiftRecord,
  StaffMember,
  TaskItem,
} from '../types/module3';
import {
  formatShiftWindow,
  rankCandidatesForDepartment,
} from '../utils/shiftUtils';
import { clampPageNumber } from '../utils/urlState';

const UNASSIGNED_PAGE_SIZE = 8;

export interface TaskAssignmentPageProps {
  unassignedTasks: TaskItem[];
  employeeWorkloads: Array<{
    employee: StaffMember;
    activeTasksCount: number;
    workloadScore?: number;
  }>;
  shifts?: ShiftRecord[];
  departments?: Department[];
  onAssignTask: (
    taskId: string,
    employeeId: string
  ) => Promise<{ success: boolean; isPendingIntegration?: boolean; error?: string }>;
  onAutoAssignPending?: (
    taskIds?: string[],
    onProgress?: (completed: number, total: number) => void
  ) => Promise<BulkAssignResponse>;
  gatewayHealth?: IntegrationHealthStatus;
  recentAssignedTasks?: TaskItem[];
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void | Promise<void>;
  isAdmin?: boolean;
  isAr?: boolean;
}

export const TaskAssignmentPage: React.FC<TaskAssignmentPageProps> = ({
  unassignedTasks,
  employeeWorkloads,
  shifts = [],
  departments = [],
  onAssignTask,
  onAutoAssignPending,
  gatewayHealth = 'configured',
  isLoading = false,
  error = null,
  onRefresh,
  isAdmin = true,
  isAr = false,
}) => {
  const [tablePage, setTablePage] = useState(1);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{
    type: 'success' | 'pending' | 'error';
    message: string;
  } | null>(null);

  // Bulk Auto-Assign state
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [bulkReport, setBulkReport] = useState<BulkAssignResponse | null>(null);

  // Optional contract-gated manual creation modal
  const allowManualCreate = isAdminBrowserTaskCreateEnabled();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDepartmentId, setNewTaskDepartmentId] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('normal');
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [createTaskError, setCreateTaskError] = useState<string | null>(null);

  const normalizedWorkloads = useMemo(
    () =>
      employeeWorkloads.map((w) => ({
        employee: w.employee,
        activeTasksCount: w.activeTasksCount,
        workloadScore: w.workloadScore ?? w.activeTasksCount,
      })),
    [employeeWorkloads]
  );

  const totalPages = Math.max(1, Math.ceil(unassignedTasks.length / UNASSIGNED_PAGE_SIZE));
  const safePage = clampPageNumber(tablePage, unassignedTasks.length, UNASSIGNED_PAGE_SIZE);

  useEffect(() => {
    if (safePage !== tablePage) {
      setTablePage(safePage);
    }
  }, [safePage, tablePage]);

  const paginatedUnassigned = useMemo(() => {
    const start = (safePage - 1) * UNASSIGNED_PAGE_SIZE;
    return unassignedTasks.slice(start, start + UNASSIGNED_PAGE_SIZE);
  }, [unassignedTasks, safePage]);

  const selectedCandidatePool = useMemo(() => {
    if (!selectedTask) return null;
    return rankCandidatesForDepartment(
      normalizedWorkloads,
      shifts,
      selectedTask.departmentId
    );
  }, [selectedTask, normalizedWorkloads, shifts]);

  const handleOpenAssignModal = (task: TaskItem) => {
    setSelectedTask(task);
    const pool = rankCandidatesForDepartment(
      normalizedWorkloads,
      shifts,
      task.departmentId
    );
    setSelectedStaffId(pool.recommendedCandidate?.employee.id || '');
  };

  const handleConfirmAssignment = async () => {
    if (!selectedTask || !selectedStaffId || isSubmitting) return;

    setIsSubmitting(true);
    setFeedbackNotice(null);
    try {
      const result = await onAssignTask(selectedTask.id, selectedStaffId);

      if (result.isPendingIntegration) {
        setFeedbackNotice({
          type: 'pending',
          message:
            result.error ||
            (isAr
              ? 'وظيفة workflow-gateway غير متاحة حالياً. تم منع التعديل المباشر التزاماً بعقد التكامل.'
              : 'Edge Function workflow-gateway is unreachable. Direct browser fallback is disabled per contract.'),
        });
      } else if (!result.success) {
        setFeedbackNotice({
          type: 'error',
          message: result.error || (isAr ? 'فشلت عملية الإسناد' : 'Failed to assign task'),
        });
      } else {
        setFeedbackNotice({
          type: 'success',
          message: isAr
            ? `تم إسناد المهمة ${selectedTask.taskNumber} بنجاح عبر بوابة workflow-gateway.`
            : `Task ${selectedTask.taskNumber} assigned successfully via workflow-gateway.`,
        });
        setSelectedTask(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedbackNotice({ type: 'error', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBulkAutoAssign = async () => {
    if (!onAutoAssignPending || isBulkRunning) return;
    const pendingTaskIds = unassignedTasks
      .filter((t) => t.status === 'pending')
      .map((t) => t.id);

    setShowBulkConfirm(false);
    setIsBulkRunning(true);
    setBulkReport(null);
    setBulkProgress({ done: 0, total: pendingTaskIds.length });

    try {
      const res = await onAutoAssignPending(pendingTaskIds, (done, total) => {
        setBulkProgress({ done, total });
      });
      setBulkReport(res);
      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setIsBulkRunning(false);
      setBulkProgress(null);
    }
  };

  const handleCreateTask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!allowManualCreate || isCreatingTask) return;
    setCreateTaskError(null);

    if (!newTaskTitle.trim() || !newTaskDepartmentId) {
      setCreateTaskError(
        isAr
          ? 'يرجى إدخال عنوان المهمة واختيار القسم.'
          : 'Please enter a task title and select a department.'
      );
      return;
    }

    setIsCreatingTask(true);
    try {
      const res = await taskService.createTask(
        {
          title: newTaskTitle,
          departmentId: newTaskDepartmentId,
          priority: newTaskPriority,
        },
        isAdmin ? 'admin' : 'employee'
      );

      if (!res.success) {
        setCreateTaskError(res.error || 'Failed to create task');
        return;
      }

      setNewTaskTitle('');
      setNewTaskDepartmentId('');
      setIsCreateModalOpen(false);
      setFeedbackNotice({
        type: 'success',
        message: isAr
          ? 'تم إنشاء المهمة وإدراجها في قائمة الانتظار.'
          : 'Task created and queued for assignment.',
      });
      await onRefresh?.();
    } finally {
      setIsCreatingTask(false);
    }
  };

  if (!isAdmin) {
    return (
      <ErrorState
        title={isAr ? 'مخصص للمشرفين فقط' : 'Administrator Access Required'}
        message={
          isAr
            ? 'شاشة توزيع وإسناد المهام متاحة لحسابات المديرين (Admin) فقط.'
            : 'The Task Assignment Engine is restricted to hotel administrators.'
        }
      />
    );
  }

  if (isLoading) {
    return (
      <LoadingState
        message={
          isAr
            ? 'جاري تحميل المهام غير المسندة والورديات وأعباء الموظفين...'
            : 'Loading unassigned queue, active shifts, and staff workloads...'
        }
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        title={isAr ? 'تعذر تحميل بيانات الإسناد' : 'Failed to load assignment data'}
        message={error}
        onRetry={onRefresh}
      />
    );
  }

  const pendingCount = unassignedTasks.filter((t) => t.status === 'pending').length;

  const renderGatewayStatusBadge = () => {
    if (gatewayHealth === 'verified') {
      return (
        <span className="text-xs font-semibold px-2.5 py-1 bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] rounded-full">
          {isAr ? 'بوابة workflow-gateway: محققة' : 'Gateway: Verified'}
        </span>
      );
    }
    if (gatewayHealth === 'unavailable' || gatewayHealth === 'error') {
      return (
        <span className="text-xs font-semibold px-2.5 py-1 bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] rounded-full">
          {isAr ? 'بوابة workflow-gateway: غير متاحة' : 'Gateway: Unavailable'}
        </span>
      );
    }
    return (
      <span className="text-xs font-semibold px-2.5 py-1 bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE] rounded-full">
        {isAr ? 'بوابة workflow-gateway: مهيأة' : 'Gateway: Configured'}
      </span>
    );
  };

  const unassignedColumns: Column<TaskItem>[] = [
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
      header: isAr ? 'تفاصيل المهمة والقسم' : 'Title & Department',
      render: (t) => (
        <div>
          <div className="font-semibold text-xs text-[#263445]">
            {isAr ? t.titleAr || t.title : t.title}
          </div>
          <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-1.5 mt-0.5">
            <span className="text-[#267C83] font-medium">{t.departmentName}</span>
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
      key: 'sla',
      header: isAr ? 'مهلة الـ SLA' : 'SLA',
      render: (t) =>
        t.dueAt ? (
          <SlaBadge
            dueAt={t.dueAt}
            createdAt={t.createdAt}
            status={t.status}
            isAr={isAr}
            size="sm"
          />
        ) : (
          <span className="text-xs text-[#94A3B8]">—</span>
        ),
    },
    {
      key: 'actions',
      header: isAr ? 'إجراء الإسناد' : 'Assignment',
      align: 'end',
      render: (t) => (
        <button
          type="button"
          onClick={() => handleOpenAssignModal(t)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 transition-colors cursor-pointer"
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>{isAr ? 'إسناد المهمة' : 'Assign Task'}</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Contract, Shift Policy & Bulk Actions Header */}
      <div className="p-5 bg-white rounded-xl border border-[#E2E8F0] shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#16324F] text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr
                  ? 'محرك الإسناد المراعي للورديات والأوزان (Shift & Priority-Weighted Engine)'
                  : 'Shift-Aware & Priority-Weighted Assignment Engine'}
              </h3>
              <p className="text-xs text-[#64748B]">
                {isAr
                  ? 'يفضّل الموظفين النشطين داخل الوردية الحالية بأقل عبء موزون (عاجل=3، عالي=2، عادي/منخفض=1)'
                  : 'Prefers active on-shift department staff with lowest weighted load (urgent=3, high=2, normal/low=1)'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {renderGatewayStatusBadge()}

            {onAutoAssignPending && (
              <button
                type="button"
                disabled={pendingCount === 0 || isBulkRunning}
                onClick={() => setShowBulkConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#267C83] text-white hover:bg-[#1E6369] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isBulkRunning && bulkProgress
                    ? isAr
                      ? `جاري الإسناد (${bulkProgress.done}/${bulkProgress.total})...`
                      : `Auto-Assigning (${bulkProgress.done}/${bulkProgress.total})...`
                    : isAr
                    ? `إسناد تلقائي للمعلقة (${pendingCount})`
                    : `Auto-Assign Pending (${pendingCount})`}
                </span>
              </button>
            )}

            {allowManualCreate && (
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 transition-colors cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'إنشاء مهمة (Dev)' : 'Create Task (Dev)'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#64748B]">
          <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
            <span className="font-bold text-[#16324F] block mb-0.5">
              {isAr ? '1. مصدر إنشاء المهام (عقد الفريق)' : '1. Task Creation Contract (M2 / M4 → M3)'}
            </span>
            <span>
              {isAr
                ? 'تُنشأ المهام آلياً عند تصنيف طلب النزيل في موديول 2 أو حدث تسجيل الخروج في موديول 4.'
                : 'Tasks originate automatically from Module 2 classified guest requests and Module 4 checkout events.'}
            </span>
          </div>

          <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
            <span className="font-bold text-[#16324F] block mb-0.5">
              {isAr ? '2. سياسة الورديات وعدم الإسناد الصامت' : '2. Shift & Off-Duty Protection Policy'}
            </span>
            <span>
              {shifts.length > 0
                ? isAr
                  ? `تم تحميل ${shifts.length} وردية من موديول 4 (UTC). لا يتم إسناد أي موظف خارج الخدمة (Off Duty) أبداً.`
                  : `${shifts.length} Module 4 shift window(s) active (UTC). Off-duty staff are never silently assigned.`
                : isAr
                ? 'لا توجد ورديات مجدولة حالياً في جدول shifts؛ يتم الاعتماد على حالة التوافر في الخدمة (On Duty) مع العبء الموزون.'
                : 'No scheduled rows in Module 4 `shifts` right now; falling back visibly to active On-Duty department staff.'}
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackNotice && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
            feedbackNotice.type === 'success'
              ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#166534]'
              : feedbackNotice.type === 'pending'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626]'
          }`}
        >
          {feedbackNotice.type === 'success' && (
            <Check className="w-4 h-4 shrink-0 text-[#16A34A] mt-0.5" />
          )}
          {feedbackNotice.type === 'pending' && (
            <Clock className="w-4 h-4 shrink-0 text-[#D97706] mt-0.5" />
          )}
          {feedbackNotice.type === 'error' && (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#DC2626] mt-0.5" />
          )}
          <div className="font-medium leading-relaxed">{feedbackNotice.message}</div>
        </div>
      )}

      {/* Bulk Auto-Assign Per-Task Report */}
      {bulkReport && (
        <div className="p-4 bg-white rounded-xl border border-[#CBD5E1] shadow-xs space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F5F9] pb-2">
            <span className="font-bold text-[#16324F]">
              {isAr
                ? 'تقرير نتائج الإسناد التلقائي الدفعي'
                : 'Auto-Assign Pending — Execution Report'}
            </span>
            <button
              type="button"
              onClick={() => setBulkReport(null)}
              className="text-[11px] text-[#64748B] hover:text-[#16324F] underline cursor-pointer"
            >
              {isAr ? 'إخفاء التقرير' : 'Close Report'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="p-2 rounded-lg bg-[#DCFCE7]/50 border border-[#86EFAC]">
              <div className="font-bold text-sm text-[#166534]">{bulkReport.summary.assigned}</div>
              <div className="text-[11px] text-[#166534]">{isAr ? 'تم إسنادها' : 'Assigned'}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#FEF3C7]/60 border border-[#FDE68A]">
              <div className="font-bold text-sm text-[#92400E]">
                {bulkReport.summary.noEligibleStaff}
              </div>
              <div className="text-[11px] text-[#92400E]">
                {isAr ? 'بدون موظف مؤهل' : 'No Eligible Staff'}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE]">
              <div className="font-bold text-sm text-[#1E40AF]">
                {bulkReport.summary.skippedConcurrent}
              </div>
              <div className="text-[11px] text-[#1E40AF]">
                {isAr ? 'تخطي متزامن' : 'Skipped (Already Assigned)'}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[#FEE2E2]/60 border border-[#FCA5A5]">
              <div className="font-bold text-sm text-[#DC2626]">{bulkReport.summary.failed}</div>
              <div className="text-[11px] text-[#DC2626]">{isAr ? 'فشل' : 'Failed'}</div>
            </div>
          </div>

          {bulkReport.error && (
            <p className="text-[#DC2626] font-medium">{bulkReport.error}</p>
          )}

          {bulkReport.results.length > 0 && (
            <div className="max-h-48 overflow-y-auto divide-y divide-[#F1F5F9]">
              {bulkReport.results.map((r) => (
                <div key={r.taskId} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[#263445]">{r.title}</span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.outcome === 'assigned'
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : r.outcome === 'no_eligible_staff'
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : r.outcome === 'skipped_concurrent'
                        ? 'bg-[#EFF6FF] text-[#1E40AF]'
                        : 'bg-[#FEE2E2] text-[#DC2626]'
                    }`}
                  >
                    {r.outcome === 'assigned'
                      ? `${isAr ? 'أُسندت لـ' : '→'} ${r.assignedEmployeeName || 'Staff'}`
                      : r.outcome}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unassigned Tasks Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#16324F]">
              {isAr ? 'قائمة المهام غير المسندة' : 'Unassigned Open Tasks Queue'}
            </h3>
            <p className="text-xs text-[#64748B]">
              {isAr
                ? 'مهام مفتوحة بدون موظف مسند (assigned_employee_id IS NULL)'
                : 'Open tasks where assigned_employee_id IS NULL'}
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 bg-[#FEF3C7] text-[#D97706] rounded-full">
            {unassignedTasks.length} {isAr ? 'مهمة غير مسندة' : 'unassigned'}
          </span>
        </div>

        <DataTable
          columns={unassignedColumns}
          data={paginatedUnassigned}
          keyExtractor={(t) => t.id}
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={unassignedTasks.length}
          pageSize={UNASSIGNED_PAGE_SIZE}
          onPageChange={setTablePage}
          isAr={isAr}
          emptyTitle={isAr ? 'لا توجد مهام غير مسندة' : 'No unassigned tasks'}
          emptyDescription={
            isAr
              ? 'جميع المهام المفتوحة تم إسنادها بنجاح إلى الموظفين النشطين.'
              : 'All current open tasks have been assigned to active staff members.'
          }
        />
      </div>

      {/* Active Staff Workloads & Shift Availability Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#267C83]" />
              <span>
                {isAr
                  ? 'أعباء العمل الموزونة وحالة الورديات للموظفين النشطين'
                  : 'Active Staff Shift Availability & Priority-Weighted Workloads'}
              </span>
            </h4>
            <p className="text-[11px] text-[#64748B]">
              {isAr
                ? 'نقاط العبء الموزون: عاجل (3) + عالي (2) + عادي/منخفض (1)'
                : 'Weighted score = urgent (3) + high (2) + normal/low (1) across assigned & in-progress tasks'}
            </p>
          </div>
          <span className="text-xs text-[#64748B]">
            {normalizedWorkloads.length} {isAr ? 'موظف نشط' : 'active on-duty staff'}
          </span>
        </div>

        {normalizedWorkloads.length === 0 ? (
          <div className="p-6 bg-white rounded-xl border border-[#E2E8F0] text-center text-xs text-[#64748B]">
            {isAr
              ? 'لا يوجد موظفون في حالة خدمة نشطة حالياً.'
              : 'No active on-duty employees found in the employees table.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {normalizedWorkloads.map(({ employee, activeTasksCount, workloadScore }) => {
              const shiftStatus = employee.shiftStatus || 'unscheduled';
              const shiftBadge =
                shiftStatus === 'on_shift'
                  ? {
                      cls: 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]',
                      label: isAr ? 'في الوردية الآن' : 'On Shift',
                    }
                  : shiftStatus === 'off_shift'
                  ? {
                      cls: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
                      label: isAr ? 'خارج الوردية' : 'Off Shift',
                    }
                  : {
                      cls: 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]',
                      label: isAr ? 'بدون جدول وردية' : 'No Shift Schedule',
                    };

              return (
                <div
                  key={employee.id}
                  className="p-3.5 bg-white rounded-xl border border-[#E2E8F0] shadow-xs text-xs space-y-2.5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#16324F] truncate">
                        {employee.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          workloadScore === 0
                            ? 'bg-[#DCFCE7] text-[#16A34A]'
                            : workloadScore <= 4
                            ? 'bg-[#EFF6FF] text-[#2563EB]'
                            : 'bg-[#FEF3C7] text-[#D97706]'
                        }`}
                      >
                        {workloadScore} {isAr ? 'نقطة' : 'pts'} ({activeTasksCount})
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B] block mt-0.5">
                      {employee.role}
                    </span>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${shiftBadge.cls}`}
                      >
                        <CalendarClock className="w-3 h-3" />
                        <span>{shiftBadge.label}</span>
                      </span>
                    </div>

                    {employee.currentShift && (
                      <div className="text-[10px] text-[#166534] mt-1 font-mono">
                        {formatShiftWindow(employee.currentShift, isAr)}
                      </div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[#F1F5F9] text-[10px] text-[#64748B] font-medium">
                    {employee.departmentName}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Manual Shift-Aware Assignment Modal via Gateway */}
      {selectedTask && selectedCandidatePool && (
        <Modal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          title={isAr ? 'إسناد المهمة عبر الـ Gateway' : 'Assign Task via Gateway'}
          subtitle={`${selectedTask.taskNumber} • ${selectedTask.departmentName}`}
          footer={
            <>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmAssignment}
                disabled={!selectedStaffId || isSubmitting}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 disabled:opacity-50 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  <span className="inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تأكيد الإسناد' : 'Execute Assignment'}</span>
                  </>
                )}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] text-xs space-y-1">
              <div className="font-semibold text-[#16324F]">
                {isAr ? selectedTask.titleAr || selectedTask.title : selectedTask.title}
              </div>
              <div className="text-[#64748B]">
                {selectedTask.description ||
                  (isAr ? 'لا يوجد وصف إضافي.' : 'No description provided.')}
              </div>
            </div>

            <div
              className={`p-3 rounded-lg border text-xs ${
                selectedCandidatePool.policyNotice.variant === 'on_shift'
                  ? 'bg-[#DCFCE7]/50 border-[#86EFAC] text-[#166534]'
                  : selectedCandidatePool.policyNotice.variant === 'no_eligible_staff'
                  ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              }`}
            >
              {isAr
                ? selectedCandidatePool.policyNotice.messageAr
                : selectedCandidatePool.policyNotice.messageEn}
            </div>

            {selectedCandidatePool.eligibleCandidates.length > 0 && (
              <SelectField
                label={
                  isAr
                    ? 'اختر الموظف المؤهل في القسم (مرتب حسب الوردية والعبء الموزون)'
                    : 'Select Eligible Department Employee (Ranked by Shift & Weighted Load)'
                }
                value={selectedStaffId}
                onChange={setSelectedStaffId}
                options={selectedCandidatePool.eligibleCandidates.map((c) => {
                  const shiftTag =
                    c.shiftStatus === 'on_shift'
                      ? isAr
                        ? 'في الوردية'
                        : 'On Shift'
                      : c.shiftStatus === 'off_shift'
                      ? isAr
                        ? 'خارج الوردية'
                        : 'Outside Shift'
                      : isAr
                      ? 'بدون جدول وردية'
                      : 'Unscheduled';

                  return {
                    value: c.employee.id,
                    label: `${c.employee.name} (${c.employee.role}) • ${shiftTag} • ${c.workloadScore} pts (${c.activeTasksCount} active)`,
                  };
                })}
              />
            )}

            <div className="p-3 bg-[#EFF6FF] rounded-lg border border-[#BFDBFE] text-xs text-[#1E40AF] flex items-start gap-2">
              <Layers className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'يتم التنفيذ حصرياً عبر الدالة السحابية workflow-gateway مع التحقق من صلاحية المدير وتسجيل حدث التدقيق.'
                  : 'Executes exclusively via Edge Function `workflow-gateway` (`assign_task`) with server-side admin verification and audit logging.'}
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* Bulk Auto-Assign Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showBulkConfirm}
        onClose={() => setShowBulkConfirm(false)}
        onConfirm={handleConfirmBulkAutoAssign}
        title={isAr ? 'تأكيد الإسناد التلقائي للمهام المعلقة' : 'Confirm Shift-Aware Auto-Assign Pending'}
        message={
          isAr
            ? `سيقوم النظام بفحص ${pendingCount} مهمة في حالة pending وإسناد كل مهمة إلى الموظف النشط الأقل عبئاً في نفس القسم (مع أولوية المتواجدين في الوردية). لن يتم إسناد أي موظف خارج الخدمة، وستُعرض نتيجة كل مهمة بوضوح.`
            : `This will evaluate ${pendingCount} pending task(s) and assign each to the lowest-weighted active employee in its department (preferring staff currently on shift). Off-duty staff are never assigned, and partial failures will be reported per task.`
        }
        confirmLabel={isAr ? 'بدء الإسناد التلقائي' : 'Run Auto-Assign'}
        cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
        isLoading={isBulkRunning}
      />

      {/* Optional Dev Manual Task Modal (only when VITE_ENABLE_ADMIN_BROWSER_TASK_CREATE=true) */}
      {allowManualCreate && isCreateModalOpen && (
        <Modal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          title={isAr ? 'إنشاء مهمة اختبارية (Dev Flag)' : 'Create Test Task (Dev Flag Enabled)'}
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] text-[#64748B]"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isCreatingTask}
                onClick={() => void handleCreateTask()}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white"
              >
                {isAr ? 'إنشاء' : 'Create'}
              </button>
            </>
          }
        >
          <form onSubmit={handleCreateTask} className="space-y-3">
            {createTaskError && (
              <div className="p-2.5 bg-[#FEF2F2] border border-[#FCA5A5] rounded-lg text-xs text-[#DC2626]">
                {createTaskError}
              </div>
            )}
            <FormInput
              label={isAr ? 'العنوان' : 'Title'}
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              required
            />
            <SelectField
              label={isAr ? 'القسم' : 'Department'}
              value={newTaskDepartmentId}
              onChange={setNewTaskDepartmentId}
              options={departments.map((d) => ({ value: d.id, label: d.name }))}
            />
            <SelectField
              label={isAr ? 'الأولوية' : 'Priority'}
              value={newTaskPriority}
              onChange={(v) => setNewTaskPriority(v as TaskPriority)}
              options={[
                { value: 'urgent', label: 'urgent' },
                { value: 'high', label: 'high' },
                { value: 'normal', label: 'normal' },
                { value: 'low', label: 'low' },
              ]}
            />
          </form>
        </Modal>
      )}
    </div>
  );
};

export default TaskAssignmentPage;
