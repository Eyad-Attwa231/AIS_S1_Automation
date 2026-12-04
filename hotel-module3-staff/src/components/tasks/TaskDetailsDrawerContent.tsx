import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Play,
  RotateCcw,
  Ban,
  Clock,
  Layers,
  AlertCircle,
  UserCheck,
  MessageSquareLock,
  Sparkles,
  Send,
  ShieldAlert,
  History,
} from 'lucide-react';
import { StatusBadge } from '../shared/StatusBadge';
import { SlaBadge } from '../shared/SlaBadge';
import { SelectField } from '../shared/SelectField';
import type {
  ShiftRecord,
  StaffMember,
  TaskInternalNote,
  TaskItem,
  TaskLifecycleEvent,
} from '../../types/module3';
import type { TaskStatus } from '../../types/task';
import { getAllowedNextStatuses, isOpenTaskStatus } from '../../utils/taskLifecycle';
import { formatShiftWindow, rankCandidatesForDepartment } from '../../utils/shiftUtils';
import {
  buildDeterministicOperationalInsights,
  buildTaskResolutionChecklist,
} from '../../utils/operationalAnalysis';
import {
  isDbAuditAndNotesEnabled,
  taskService,
} from '../../services/taskService';
import {
  aiInsightsService,
  isServerAiEdgeEnabled,
  type AiAnalysisResponse,
} from '../../services/aiInsightsService';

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

export interface TaskDetailsDrawerContentProps {
  task: TaskItem;
  currentUser: StaffMember;
  userRole: 'admin' | 'employee' | 'guest' | null;
  isAdmin: boolean;
  isAr: boolean;
  isUpdating: boolean;
  updateError: string | null;
  employeeWorkloads: Array<{
    employee: StaffMember;
    activeTasksCount: number;
    workloadScore?: number;
  }>;
  shifts: ShiftRecord[];
  staffList: StaffMember[];
  onStatusChange: (newStatus: TaskStatus) => Promise<void>;
  onReassignTask?: (params: {
    taskId: string;
    employeeId: string;
    reason?: string;
    previousEmployeeId?: string | null;
  }) => Promise<{ success: boolean; isPendingIntegration?: boolean; error?: string }>;
}

export const TaskDetailsDrawerContent: React.FC<TaskDetailsDrawerContentProps> = ({
  task,
  currentUser,
  userRole,
  isAdmin,
  isAr,
  isUpdating,
  updateError,
  employeeWorkloads,
  shifts,
  staffList,
  onStatusChange,
  onReassignTask,
}) => {
  // Audit trail state
  const [auditEvents, setAuditEvents] = useState<TaskLifecycleEvent[]>([]);
  const [isPersistedAudit, setIsPersistedAudit] = useState(false);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Internal staff notes state
  const [notes, setNotes] = useState<TaskInternalNote[]>([]);
  const [isNotesTableAvailable, setIsNotesTableAvailable] = useState(true);
  const [noteInput, setNoteInput] = useState('');
  const [isPostingNote, setIsPostingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Admin Reassignment state
  const [reassignStaffId, setReassignStaffId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);
  const [reassignFeedback, setReassignFeedback] = useState<{
    type: 'success' | 'error' | 'pending';
    text: string;
  } | null>(null);

  // Task AI Insights state
  const [aiResponse, setAiResponse] = useState<AiAnalysisResponse | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);

  const normalizedWorkloads = employeeWorkloads.map((w) => ({
    employee: w.employee,
    activeTasksCount: w.activeTasksCount,
    workloadScore: w.workloadScore ?? w.activeTasksCount,
  }));

  const candidatePool = rankCandidatesForDepartment(
    normalizedWorkloads,
    shifts,
    task.departmentId
  );

  useEffect(() => {
    let active = true;
    setIsLoadingAudit(true);
    setAiResponse(null);
    setReassignFeedback(null);
    setNoteError(null);

    const defaultCandidate = candidatePool.eligibleCandidates.find(
      (c) => c.employee.id !== task.assignedEmployeeId
    );
    setReassignStaffId(
      defaultCandidate?.employee.id ||
        candidatePool.recommendedCandidate?.employee.id ||
        ''
    );
    setReassignReason('');

    Promise.all([
      taskService.getTaskAuditEvents(task.id, task, staffList),
      taskService.getTaskInternalNotes(task.id),
    ])
      .then(([auditRes, notesRes]) => {
        if (!active) return;
        setAuditEvents(auditRes.data);
        setIsPersistedAudit(auditRes.isPersistedTable);
        setNotes(notesRes.data);
        setIsNotesTableAvailable(notesRes.isTableAvailable);
      })
      .finally(() => {
        if (active) setIsLoadingAudit(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, task.status, task.assignedEmployeeId]);

  const allowedTargets = getAllowedNextStatuses(task.status, {
    isAdmin,
    hasAssignee: Boolean(task.assignedEmployeeId),
  });

  const isOffDutyEmployee = !isAdmin && currentUser.isActive === false;
  const serverAiEnabled = isServerAiEdgeEnabled();
  const dbAuditEnabled = isDbAuditAndNotesEnabled();

  const checklist = buildTaskResolutionChecklist(task, isAr);

  const handleConfirmReassign = async () => {
    if (!onReassignTask || !reassignStaffId || isReassigning) return;
    if (reassignStaffId === task.assignedEmployeeId) {
      setReassignFeedback({
        type: 'error',
        text: isAr
          ? 'المهمة مسندة بالفعل لهذا الموظف.'
          : 'This employee is already assigned to the task.',
      });
      return;
    }

    setIsReassigning(true);
    setReassignFeedback(null);
    try {
      const res = await onReassignTask({
        taskId: task.id,
        employeeId: reassignStaffId,
        reason: reassignReason.trim() || undefined,
        previousEmployeeId: task.assignedEmployeeId,
      });

      if (res.isPendingIntegration) {
        setReassignFeedback({
          type: 'pending',
          text:
            res.error ||
            (isAr
              ? 'بوابة workflow-gateway غير متاحة حالياً.'
              : 'workflow-gateway is currently unavailable.'),
        });
      } else if (!res.success) {
        setReassignFeedback({
          type: 'error',
          text: res.error || (isAr ? 'فشلت إعادة الإسناد.' : 'Reassignment failed.'),
        });
      } else {
        setReassignFeedback({
          type: 'success',
          text: isAr
            ? 'تمت إعادة إسناد المهمة وإشعار الموظفين المعنيين بنجاح.'
            : 'Task reassigned and affected staff notified.',
        });
        setReassignReason('');
        const refreshedAudit = await taskService.getTaskAuditEvents(task.id, task, staffList);
        setAuditEvents(refreshedAudit.data);
      }
    } finally {
      setIsReassigning(false);
    }
  };

  const handleAddInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim() || isPostingNote) return;

    setIsPostingNote(true);
    setNoteError(null);
    try {
      const res = await taskService.addTaskInternalNote({
        taskId: task.id,
        authorProfileId: currentUser.profileId,
        authorName: currentUser.name,
        callerRole: userRole,
        body: noteInput,
      });

      if (!res.success || !res.note) {
        setNoteError(res.error || (isAr ? 'تعذر حفظ الملاحظة.' : 'Failed to save note.'));
        return;
      }

      setNotes((prev) => [...prev, res.note!]);
      setNoteInput('');
    } finally {
      setIsPostingNote(false);
    }
  };

  const handleRunTaskAi = async () => {
    if (isAiLoading || (userRole !== 'admin' && userRole !== 'employee')) return;
    setIsAiLoading(true);
    try {
      const res = await aiInsightsService.requestAnalysis({
        userId: currentUser.profileId || currentUser.id,
        role: isAdmin ? 'admin' : 'employee',
        mode: 'task',
        taskId: task.id,
        locale: isAr ? 'ar' : 'en',
        watermark: `${task.status}-${task.assignedEmployeeId || 'none'}`,
      });
      setAiResponse(res);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handlePreviewDeterministicTaskDemo = () => {
    const localInsights = buildDeterministicOperationalInsights({
      tasks: [task],
      departments: [],
      staffList,
      shifts,
    });
    setAiResponse(
      aiInsightsService.buildExplicitDeterministicDemo({
        mode: 'task',
        insights: localInsights,
        task,
        isAr,
      })
    );
  };

  const formatEventLabel = (ev: TaskLifecycleEvent): string => {
    const type = String(ev.eventType).toLowerCase();
    if (type === 'created') return isAr ? 'إنشاء المهمة' : 'Task Created';
    if (type === 'assigned') {
      return isAr
        ? `تم الإسناد${ev.newAssigneeName ? ` إلى ${ev.newAssigneeName}` : ''}`
        : `Assigned${ev.newAssigneeName ? ` to ${ev.newAssigneeName}` : ''}`;
    }
    if (type === 'reassigned') {
      return isAr
        ? `إعادة إسناد${ev.oldAssigneeName ? ` من ${ev.oldAssigneeName}` : ''}${
            ev.newAssigneeName ? ` إلى ${ev.newAssigneeName}` : ''
          }`
        : `Reassigned${ev.oldAssigneeName ? ` from ${ev.oldAssigneeName}` : ''}${
            ev.newAssigneeName ? ` to ${ev.newAssigneeName}` : ''
          }`;
    }
    if (type === 'resolved') return isAr ? 'اكتمال وإغلاق المهمة' : 'Task Completed & Resolved';
    if (type === 'reopened') return isAr ? 'إعادة فتح المهمة' : 'Task Reopened';
    if (type === 'cancelled') return isAr ? 'إلغاء المهمة' : 'Task Cancelled';
    if (type === 'escalated') return isAr ? 'تصعيد تجاوز الـ SLA' : 'SLA Escalated';
    if (type === 'note_added') return isAr ? 'إضافة ملاحظة داخلية' : 'Internal Note Added';
    return isAr
      ? `تغيير الحالة (${ev.fromStatus || '—'} ← ${ev.toStatus || '—'})`
      : `Status Changed (${ev.fromStatus || '—'} → ${ev.toStatus || '—'})`;
  };

  return (
    <div className="space-y-5">
      {/* Error banner if update fails */}
      {updateError && (
        <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl text-xs text-[#DC2626] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{updateError}</span>
        </div>
      )}

      {/* Top metadata strip */}
      <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge status={task.status} locale={isAr ? 'ar' : 'en'} size="md" />
          <StatusBadge status={task.priority} locale={isAr ? 'ar' : 'en'} size="md" />
          {task.dueAt ? (
            <SlaBadge
              dueAt={task.dueAt}
              createdAt={task.createdAt}
              status={task.status}
              isAr={isAr}
              size="md"
            />
          ) : (
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]">
              {isAr ? 'بدون مهلة SLA' : 'No SLA deadline'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {task.assignedTo?.name && (
            <span className="text-xs font-medium text-[#263445] bg-white px-2.5 py-1 rounded-md border border-[#E2E8F0]">
              {isAr ? `المسند إليه: ${task.assignedTo.name}` : `Assignee: ${task.assignedTo.name}`}
            </span>
          )}
          {task.roomNumber && (
            <div className="text-xs font-bold text-[#16324F] bg-white px-3 py-1 rounded-md border border-[#E2E8F0]">
              {isAr ? `الغرفة: ${task.roomNumber}` : `Room: #${task.roomNumber}`}
            </div>
          )}
        </div>
      </div>

      {/* Task Description */}
      <div>
        <h4 className="text-sm font-bold text-[#16324F] mb-1">
          {isAr ? task.titleAr || task.title : task.title}
        </h4>
        <p className="text-xs text-[#64748B] leading-relaxed">
          {task.description ||
            (isAr ? 'لا يوجد وصف إضافي للمهمة.' : 'No detailed description provided.')}
        </p>
      </div>

      {/* Origin, Module 2 Classification & Reverse Status Sync Contract */}
      <div className="p-3.5 bg-[#EFF6FF] rounded-xl border border-[#BFDBFE] text-xs text-[#1E40AF] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{isAr ? 'المصدر: ' : 'Integration Origin: '}</span>
            <span>{task.sourceModule}</span>
            {task.guestRequestId && (
              <span className="font-mono bg-white px-2 py-0.5 rounded text-[11px] border border-[#BFDBFE]">
                Ref: {task.guestRequestId.slice(0, 8)}…
              </span>
            )}
            {task.guestRequestStatus && (
              <span className="bg-white px-2 py-0.5 rounded text-[11px] font-semibold border border-[#BFDBFE] text-[#16324F]">
                M2 Status: {task.guestRequestStatus}
              </span>
            )}
          </div>
          <Layers className="w-4 h-4 text-[#2563EB] shrink-0" />
        </div>

        {task.guestRequestId && dbAuditEnabled && (
          <div className="text-[11px] text-[#1E3A8A] bg-white/70 px-2.5 py-1.5 rounded-lg border border-[#BFDBFE]/80">
            {isAr
              ? 'مزامنة عكسية تلقائية (M3 ➔ M2): بدء التنفيذ يحدّث طلب الضيف إلى processing، وإكمال كافة المهام المرتبطة يحدّثه إلى resolved.'
              : 'M3 → M2 Reverse Sync: moving to in_progress updates the linked guest request to processing; completing all linked non-cancelled tasks marks it resolved.'}
          </div>
        )}

        {(task.aiSummary || task.requestCategory || task.sentiment) && (
          <div className="pt-2.5 border-t border-[#BFDBFE] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A8A]">
              {isAr
                ? 'تصنيف وتحليل الذكاء الاصطناعي (Module 2)'
                : 'Module 2 AI Classification & Analysis'}
            </div>
            {task.aiSummary && (
              <div className="bg-white/90 rounded-lg border border-[#BFDBFE] px-3 py-2 text-[#1E293B]">
                <span className="font-semibold text-[#1E40AF]">
                  {isAr ? 'ملخص AI: ' : 'AI Summary: '}
                </span>
                <span>{task.aiSummary}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {task.requestCategory && (
                <span className="inline-flex items-center gap-1 bg-white px-2.5 py-0.5 rounded-md border border-[#BFDBFE] text-[11px] font-semibold text-[#1E40AF]">
                  <span>{isAr ? 'التصنيف:' : 'Category:'}</span>
                  <span className="uppercase">{task.requestCategory}</span>
                </span>
              )}
              {task.sentiment && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${getSentimentBadgeClass(
                    task.sentiment
                  )}`}
                >
                  <span>{isAr ? 'تحليل المشاعر:' : 'Sentiment:'}</span>
                  <span className="capitalize">{task.sentiment}</span>
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Status Update Interaction Controls (Forward + Approved Backward Transitions) */}
      <div className="p-4 bg-white rounded-xl border border-[#E2E8F0] space-y-3">
        <label className="text-xs font-bold text-[#16324F] block">
          {isAr
            ? 'تحديث حالة المهمة (الانتقالات الأمامية والعكسية المسموحة):'
            : 'Update Task Status (Valid Lifecycle & Reopen Transitions):'}
        </label>

        {isOffDutyEmployee && (
          <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span>
              {isAr
                ? 'حسابك محدد حالياً كـ (خارج الخدمة) بواسطة المشرف. تحديث حالات المهام معطل حتى العودة للخدمة.'
                : 'Your account is currently marked Off Duty by an administrator. Task status updates are disabled while off duty.'}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(['pending', 'assigned', 'in_progress', 'completed', 'cancelled'] as TaskStatus[])
            .filter((st) => st !== 'pending' || allowedTargets.includes('pending'))
            .map((targetStatus) => {
              const isAllowed = allowedTargets.includes(targetStatus);
              const isCurrent = task.status === targetStatus;

              if (isCurrent) return null;

              const labelMap: Record<TaskStatus, { en: string; ar: string }> = {
                pending: { en: 'Return to Pending', ar: 'إرجاع للانتظار' },
                assigned: { en: 'Assigned', ar: 'تم الإسناد' },
                in_progress: {
                  en: task.status === 'completed' ? 'Reopen (In Progress)' : 'In Progress',
                  ar: task.status === 'completed' ? 'إعادة فتح (قيد التنفيذ)' : 'قيد التنفيذ',
                },
                completed: { en: 'Completed', ar: 'مكتملة' },
                cancelled: { en: 'Cancel', ar: 'إلغاء' },
              };

              const styleMap: Record<TaskStatus, string> = {
                pending: 'border-[#FCD34D] bg-[#FEF3C7] text-[#D97706] hover:bg-[#FDE68A]',
                assigned: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE]',
                in_progress: 'border-[#93C5FD] bg-[#DBEAFE] text-[#1D4ED8] hover:bg-[#BFDBFE]',
                completed: 'border-[#86EFAC] bg-[#DCFCE7] text-[#16A34A] hover:bg-[#BBF7D0]',
                cancelled: 'border-[#FCA5A5] bg-[#FEE2E2] text-[#DC2626] hover:bg-[#FECACA]',
              };

              return (
                <button
                  key={targetStatus}
                  type="button"
                  disabled={!isAllowed || isUpdating || isOffDutyEmployee}
                  onClick={() => void onStatusChange(targetStatus)}
                  className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 ${styleMap[targetStatus]}`}
                >
                  {targetStatus === 'in_progress' && <Play className="w-3.5 h-3.5 shrink-0" />}
                  {(targetStatus === 'assigned' || targetStatus === 'pending') && (
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {targetStatus === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  {targetStatus === 'cancelled' && <Ban className="w-3.5 h-3.5 shrink-0" />}
                  <span>{isAr ? labelMap[targetStatus].ar : labelMap[targetStatus].en}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Admin-Only Reassign Employee Panel */}
      {isAdmin && onReassignTask && isOpenTaskStatus(task.status) && (
        <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#267C83]" />
              <span>
                {isAr
                  ? 'إعادة إسناد المهمة لموظف آخر (Admin Only)'
                  : 'Reassign Employee (Admin Only)'}
              </span>
            </h5>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#64748B]">
              {task.departmentName}
            </span>
          </div>

          <p className="text-[11px] text-[#475569]">
            {isAr ? candidatePool.policyNotice.messageAr : candidatePool.policyNotice.messageEn}
          </p>

          {candidatePool.eligibleCandidates.length === 0 ? (
            <div className="p-2.5 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-xs text-[#92400E]">
              {isAr
                ? 'لا يوجد موظفون نشطون (On Duty) في هذا القسم لإعادة الإسناد.'
                : 'No active on-duty employees available in this department.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              <SelectField
                label={isAr ? 'الموظف المؤهل البديل' : 'Target Eligible Staff Member'}
                value={reassignStaffId}
                onChange={setReassignStaffId}
                options={candidatePool.eligibleCandidates.map((c) => {
                  const shiftTag =
                    c.shiftStatus === 'on_shift'
                      ? isAr
                        ? `في وردية (${formatShiftWindow(c.currentShift, true)})`
                        : `On Shift (${formatShiftWindow(c.currentShift, false)})`
                      : c.shiftStatus === 'off_shift'
                      ? isAr
                        ? 'خارج الوردية المجدولة'
                        : 'Outside Shift'
                      : isAr
                      ? 'بدون جدول ورديات'
                      : 'Unscheduled';

                  return {
                    value: c.employee.id,
                    label: `${c.employee.name} • ${shiftTag} • Load: ${c.workloadScore} pts (${c.activeTasksCount} tasks)`,
                  };
                })}
              />

              <div>
                <label className="text-[11px] font-semibold text-[#263445] block mb-1">
                  {isPersistedAudit
                    ? isAr
                      ? 'سبب إعادة الإسناد (اختياري — يُحفظ في سجل التدقيق)'
                      : 'Reason for Reassignment (optional — recorded in audit trail)'
                    : isAr
                    ? 'سبب إعادة الإسناد (اختياري)'
                    : 'Reason for Reassignment (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: توازن ضغط العمل أو تسليم الوردية...'
                      : 'e.g., Shift handover or SLA workload balancing...'
                  }
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#263445] focus:outline-none focus:ring-2 focus:ring-[#267C83]/30"
                />
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={!reassignStaffId || isReassigning}
                  onClick={() => void handleConfirmReassign()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 disabled:opacity-50 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>
                    {isReassigning
                      ? isAr
                        ? 'جاري إعادة الإسناد...'
                        : 'Reassigning...'
                      : isAr
                      ? 'تأكيد إعادة الإسناد'
                      : 'Confirm Reassignment'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {reassignFeedback && (
            <div
              className={`p-2.5 rounded-lg border text-xs ${
                reassignFeedback.type === 'success'
                  ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#166534]'
                  : reassignFeedback.type === 'pending'
                  ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                  : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]'
              }`}
            >
              {reassignFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Permission-Scoped Task Insights & Suggested Resolution Checklist */}
      <div className="p-4 bg-white rounded-xl border border-[#E2E8F0] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#267C83]" />
            <span>
              {serverAiEnabled
                ? isAr
                  ? 'إرشادات الحل والتحليل الذكي للمهمة'
                  : 'Suggested Resolution Checklist & Task AI Analysis'
                : isAr
                ? 'قائمة الخطوات الإرشادية المقترحة'
                : 'Suggested Resolution Checklist'}
            </span>
          </h5>

          {serverAiEnabled ? (
            <button
              type="button"
              disabled={isAiLoading}
              onClick={() => void handleRunTaskAi()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#267C83] text-[#267C83] hover:bg-[#F0FDFA] disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>
                {isAiLoading
                  ? isAr
                    ? 'جاري التحليل...'
                    : 'Analyzing...'
                  : isAr
                  ? 'تحليل المهمة عبر الخادم (AI)'
                  : 'Analyze Task via Server AI'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePreviewDeterministicTaskDemo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#267C83] text-[#267C83] hover:bg-[#F0FDFA] cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>
                {isAr ? 'معاينة الملخص الحتمي' : 'Deterministic Summary'}
              </span>
            </button>
          )}
        </div>

        <ul className="space-y-1.5 text-xs text-[#263445] list-disc ps-5">
          {(aiResponse?.explanation?.suggestedChecklist?.length
            ? aiResponse.explanation.suggestedChecklist
            : checklist
          ).map((step, i) => (
            <li key={i} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ul>

        {aiResponse && aiResponse.status === 'not_configured' && (
          <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-2">
            <div className="font-bold">
              {isAr ? 'تحليل الذكاء الاصطناعي غير مفعّل على الخادم' : 'AI Analysis Not Configured'}
            </div>
            <p className="text-[11px]">
              {aiResponse.error}
            </p>
            <button
              type="button"
              onClick={handlePreviewDeterministicTaskDemo}
              className="text-[11px] font-semibold underline hover:no-underline cursor-pointer text-[#16324F]"
            >
              {isAr
                ? 'عرض الملخص الحتمي المحلي (وضع المعاينة بدون مفتاح API)'
                : 'Show Explicit Deterministic Preview (Demo Mode — No API Key)'}
            </button>
          </div>
        )}

        {aiResponse && aiResponse.explanation && (
          <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#16324F]">
                {aiResponse.status === 'demo_deterministic'
                  ? isAr
                    ? 'معاينة حتمية محلية (DEMO — بدون مفتاح AI)'
                    : 'DEMO / DETERMINISTIC MODE (No External AI Key)'
                  : isAr
                  ? `تحليل المزود (${aiResponse.provider})`
                  : `Verified Provider Analysis (${aiResponse.provider})`}
              </span>
              <span className="text-[10px] text-[#64748B]">
                {new Date(aiResponse.generatedAt).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <p className="text-[#263445] leading-relaxed">
              {aiResponse.explanation.executiveSummary}
            </p>
            {aiResponse.explanation.uncertaintyNotes.length > 0 && (
              <p className="text-[11px] text-[#64748B] italic">
                {aiResponse.explanation.uncertaintyNotes[0]}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Internal Staff Notes Section (Only rendered when task_internal_notes is enabled/deployed) */}
      {isNotesTableAvailable && (
        <div className="p-4 bg-white rounded-xl border border-[#E2E8F0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
              <MessageSquareLock className="w-4 h-4 text-[#267C83]" />
              <span>
                {isAr
                  ? 'الملاحظات التشغيلية الداخلية للموظفين'
                  : 'Internal Staff Handover Notes'}
              </span>
            </h5>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
              <ShieldAlert className="w-3 h-3" />
              <span>
                {isAr ? 'داخلي فقط — لا يظهر للنزلاء أبداً' : 'Staff Only • Never Visible to Guests'}
              </span>
            </span>
          </div>

          {notes.length > 0 && (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="font-bold text-[#16324F]">
                      {n.authorName} ({n.authorRole})
                    </span>
                    <span>
                      {new Date(n.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-[#263445] whitespace-pre-wrap">{n.body}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddInternalNote} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={2000}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              disabled={isPostingNote}
              placeholder={
                isAr
                  ? 'أضف ملاحظة داخلية للزملاء أو المشرف...'
                  : 'Add an internal operational note for staff/supervisors...'
              }
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#263445] disabled:bg-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#267C83]/30"
            />
            <button
              type="submit"
              disabled={!noteInput.trim() || isPostingNote}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#267C83] text-white hover:bg-[#1E6369] disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ' : 'Post'}</span>
            </button>
          </form>

          {noteError && <p className="text-[11px] text-[#DC2626]">{noteError}</p>}
        </div>
      )}

      {/* Operational Audit Timeline */}
      <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#64748B]" />
            <span>
              {isPersistedAudit
                ? isAr
                  ? 'السجل التدقيقي لدورة حياة المهمة (Audit Trail)'
                  : 'Operational Audit Trail & Lifecycle History'
                : isAr
                ? 'سجل دورة حياة المهمة'
                : 'Task Lifecycle History'}
            </span>
          </h5>
          <span className="text-[10px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
            {isPersistedAudit
              ? isAr
                ? 'سجل task_events مفعل'
                : 'task_events DB ledger'
              : isAr
              ? 'طوابع دورة الحياة الأساسية'
              : 'Task lifecycle timestamps'}
          </span>
        </div>

        {isLoadingAudit ? (
          <div className="text-xs text-[#64748B] py-2">
            {isAr ? 'جاري تحميل السجل...' : 'Loading audit history...'}
          </div>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {auditEvents.map((ev) => (
              <div
                key={ev.id}
                className="p-2.5 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] text-xs flex items-start justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-[#16324F] flex items-center gap-1.5 flex-wrap">
                    <span>{formatEventLabel(ev)}</span>
                    {ev.source && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#64748B]">
                        {ev.source}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    {isAr ? 'بواسطة: ' : 'Actor: '}
                    <span className="font-medium text-[#263445]">{ev.actor}</span>
                    {ev.reason && (
                      <span className="block text-[#475569] mt-0.5">
                        {isAr ? `السبب: ${ev.reason}` : `Reason: ${ev.reason}`}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-[10px] text-[#64748B] font-mono shrink-0">
                  {new Date(ev.timestamp).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
            ))}

            {/* SLA Target Reference Row */}
            {task.dueAt && (
              <div className="p-2.5 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] text-xs flex items-start justify-between gap-3">
                <div className="font-semibold text-[#16324F] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>{isAr ? 'موعد استحقاق الـ SLA' : 'SLA Target Deadline'}</span>
                </div>
                <span className="text-[10px] text-[#64748B] font-mono shrink-0">
                  {new Date(task.dueAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default TaskDetailsDrawerContent;
