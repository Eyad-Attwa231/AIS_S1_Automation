import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  RotateCw,
  UserCheck,
  Clock,
  Layers,
  ExternalLink,
  Info,
} from 'lucide-react';
import { SelectField } from '../components/shared/SelectField';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ErrorState } from '../components/shared/ErrorState';
import type {
  Department,
  ShiftRecord,
  StaffMember,
  TaskItem,
} from '../types/module3';
import {
  buildDeterministicOperationalInsights,
  getWindowCutoffMs,
  type AnalyticsWindowKey,
  type DraftReassignmentSuggestion,
} from '../utils/operationalAnalysis';
import {
  aiInsightsService,
  isServerAiEdgeEnabled,
  type AiAnalysisResponse,
} from '../services/aiInsightsService';

export interface AiInsightsPageProps {
  tasks: TaskItem[];
  departments: Department[];
  staffList: StaffMember[];
  shifts: ShiftRecord[];
  currentUser: StaffMember;
  isAdmin: boolean;
  onOpenTaskByNumber: (taskNumber: string) => void;
  onConfirmDraftReassignment: (params: {
    taskId: string;
    employeeId: string;
    reason?: string;
    previousEmployeeId?: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
  isAr?: boolean;
}

export const AiInsightsPage: React.FC<AiInsightsPageProps> = ({
  tasks,
  departments,
  staffList,
  shifts,
  currentUser,
  isAdmin,
  onOpenTaskByNumber,
  onConfirmDraftReassignment,
  isAr = false,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<string>('ALL');
  const [windowKey, setWindowKey] = useState<AnalyticsWindowKey>('7d');
  const [aiState, setAiState] = useState<AiAnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Human confirmation dialog state for draft reassignments
  const [pendingDraft, setPendingDraft] = useState<DraftReassignmentSuggestion | null>(null);
  const [isExecutingDraft, setIsExecutingDraft] = useState(false);
  const [draftFeedback, setDraftFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const filteredTasks = useMemo(() => {
    const cutoff = getWindowCutoffMs(windowKey);
    return tasks.filter((t) => {
      if (selectedDeptId !== 'ALL' && t.departmentId !== selectedDeptId) {
        return false;
      }
      const createdMs = new Date(t.createdAt).getTime();
      const isOpen =
        t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress';
      return isOpen || (!Number.isNaN(createdMs) && createdMs >= cutoff);
    });
  }, [tasks, selectedDeptId, windowKey]);

  const filteredDepts = useMemo(
    () =>
      selectedDeptId === 'ALL'
        ? departments
        : departments.filter((d) => d.id === selectedDeptId),
    [departments, selectedDeptId]
  );

  const deterministicInsights = useMemo(
    () =>
      buildDeterministicOperationalInsights({
        tasks: filteredTasks,
        departments: filteredDepts,
        staffList,
        shifts,
      }),
    [filteredTasks, filteredDepts, staffList, shifts]
  );

  const handleRequestServerAi = async (forceRefresh = false) => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    try {
      const windowDays = windowKey === 'today' ? 1 : windowKey === '7d' ? 7 : 30;
      const res = await aiInsightsService.requestAnalysis({
        userId: currentUser.profileId || currentUser.id,
        role: isAdmin ? 'admin' : 'employee',
        mode: 'overview',
        departmentId: selectedDeptId,
        windowDays,
        locale: isAr ? 'ar' : 'en',
        watermark: `${filteredTasks.length}-${deterministicInsights.overdueOpenCount}-${deterministicInsights.unassignedPendingCount}`,
        forceRefresh,
      });
      setAiState(res);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleEnableExplicitDemoMode = () => {
    setAiState(
      aiInsightsService.buildExplicitDeterministicDemo({
        mode: 'overview',
        insights: deterministicInsights,
        isAr,
      })
    );
  };

  const handleApproveDraftReassignment = async () => {
    if (!pendingDraft || isExecutingDraft) return;
    setIsExecutingDraft(true);
    setDraftFeedback(null);
    try {
      const res = await onConfirmDraftReassignment({
        taskId: pendingDraft.taskId,
        employeeId: pendingDraft.suggestedEmployeeId,
        previousEmployeeId: pendingDraft.fromEmployeeId,
        reason: isAr ? pendingDraft.reasonAr : pendingDraft.reasonEn,
      });

      if (!res.success) {
        setDraftFeedback({
          type: 'error',
          message:
            res.error ||
            (isAr ? 'فشل تنفيذ مقترح إعادة الإسناد.' : 'Failed to execute reassignment.'),
        });
      } else {
        setDraftFeedback({
          type: 'success',
          message: isAr
            ? `تم تأكيد وإعادة إسناد المهمة ${pendingDraft.taskNumber} إلى ${pendingDraft.suggestedEmployeeName}.`
            : `Confirmed and reassigned ${pendingDraft.taskNumber} to ${pendingDraft.suggestedEmployeeName}.`,
        });
        setPendingDraft(null);
      }
    } finally {
      setIsExecutingDraft(false);
    }
  };

  if (!isAdmin) {
    return (
      <ErrorState
        title={isAr ? 'صلاحية المشرف مطلوبة' : 'Administrator Access Required'}
        message={
          isAr
            ? 'لوحة تحليلات الذكاء الاصطناعي الشاملة مخصصة للمشرفين فقط. يمكن للموظفين استخدام التحليل الذكي المخصص داخل تفاصيل مهامهم.'
            : 'The global AI Operations Insights view is restricted to administrators. Staff can access permission-scoped task insights inside their Task Details modal.'
        }
      />
    );
  }

  const maxAging = Math.max(
    1,
    deterministicInsights.agingBuckets.under1h,
    deterministicInsights.agingBuckets.oneTo4h,
    deterministicInsights.agingBuckets.fourTo24h,
    deterministicInsights.agingBuckets.over24h
  );

  return (
    <div className="space-y-6">
      {/* Control Header & Human-in-the-Loop Safeguard Notice */}
      <div className="p-5 bg-white rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#16324F] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#267C83]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#16324F]">
                {isAr
                  ? 'مركز تحليلات العمليات وإدارة المهام بالذكاء الاصطناعي'
                  : 'AI Staff Operations & Task Intelligence Center'}
              </h2>
              <p className="text-xs text-[#64748B]">
                {isAr
                  ? 'حقائق رقمية محسوبة حتمياً من قاعدة البيانات + تفسير خادمي آمن بدون أي إجراءات تلقائية غير مؤكدة'
                  : 'Deterministic database metrics paired with server-side AI synthesis — zero automated mutations'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SelectField
              value={selectedDeptId}
              onChange={setSelectedDeptId}
              options={[
                { value: 'ALL', label: isAr ? 'جميع الأقسام' : 'All Departments' },
                ...departments.map((d) => ({ value: d.id, label: d.name })),
              ]}
              className="w-44"
            />

            <SelectField
              value={windowKey}
              onChange={(v) => setWindowKey(v as AnalyticsWindowKey)}
              options={[
                { value: 'today', label: isAr ? 'اليوم' : 'Today' },
                { value: '7d', label: isAr ? 'آخر 7 أيام' : 'Last 7 Days' },
                { value: '30d', label: isAr ? 'آخر 30 يوماً' : 'Last 30 Days' },
              ]}
              className="w-36"
            />

            {isServerAiEdgeEnabled() ? (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleRequestServerAi(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                <span>
                  {isAnalyzing
                    ? isAr
                      ? 'جاري التحليل الخادمي...'
                      : 'Running Server AI...'
                    : isAr
                    ? 'طلب تحليل المزود (Server AI)'
                    : 'Run Server AI Analysis'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleEnableExplicitDemoMode}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 cursor-pointer shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? 'توليد الملخص التشغيلي الحتمي'
                    : 'Generate Deterministic Summary'}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] bg-[#F8FAFC] px-3.5 py-2.5 rounded-lg border border-[#E2E8F0]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#267C83] shrink-0" />
            <span>
              {isAr
                ? 'ضمانات الأمان والخصوصية: مفاتيح الذكاء الاصطناعي تبقى على الخادم فقط، ويتم إخفاء بيانات النزلاء الشخصية ومنع أي تقييمات عقابية للموظفين.'
                : 'Safeguards Active: Server-only API keys, PII redaction, untrusted task sandboxing, and human confirmation required for every action.'}
            </span>
          </span>
          <span className="font-mono text-[10px] text-[#64748B]">
            {isAr
              ? deterministicInsights.dataWindowLabelAr
              : deterministicInsights.dataWindowLabelEn}
          </span>
        </div>
      </div>

      {/* Server AI Provider Explanation / Honest Unconfigured State */}
      {aiState && aiState.status === 'not_configured' && (
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="font-bold text-sm flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706]" />
              <span>
                {isAr
                  ? 'تحليل الذكاء الاصطناعي السحابي غير مفعّل (AI Analysis Not Configured)'
                  : 'AI Analysis Not Configured on Server'}
              </span>
            </div>
            <p className="text-[#B45309]">{aiState.error}</p>
          </div>
          <button
            type="button"
            onClick={handleEnableExplicitDemoMode}
            className="px-3.5 py-2 rounded-lg bg-white border border-[#FCD34D] text-[#92400E] font-semibold hover:bg-[#FEF3C7] transition-colors cursor-pointer shrink-0"
          >
            {isAr
              ? 'معاينة التحليل الحتمي المحلي (Demo Mode)'
              : 'Preview Deterministic Summary (Demo Mode)'}
          </button>
        </div>
      )}

      {aiState && (aiState.status === 'provider_error' || aiState.status === 'rate_limited') && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] text-xs text-[#DC2626]">
          <strong>{isAr ? 'تنبيه خدمة التحليل: ' : 'AI Service Notice: '}</strong>
          {aiState.error}
        </div>
      )}

      {aiState && aiState.explanation && (
        <div className="p-5 bg-white rounded-xl border border-[#267C83]/40 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F5F9] pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#267C83]" />
              <span className="text-xs font-bold text-[#16324F]">
                {aiState.status === 'demo_deterministic'
                  ? isAr
                    ? 'ملخص تنفيذي حتمي محلي'
                    : 'Deterministic Executive Summary'
                  : isAr
                  ? 'الملخص التنفيذي من مزود الذكاء الاصطناعي'
                  : 'Verified Server AI Executive Synthesis'}
              </span>
              {aiState.status === 'demo_deterministic' ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                  DEMO / DETERMINISTIC — NO API KEY
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]">
                  {aiState.provider} • {aiState.model}
                  {aiState.cached ? ' (cached)' : ''}
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#64748B]">
              {new Date(aiState.generatedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#263445] leading-relaxed font-medium">
            {aiState.explanation.executiveSummary}
          </p>

          {aiState.explanation.observations.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {aiState.explanation.observations.map((obs, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#16324F]">
                      {obs.kind}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {obs.evidenceRefs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenTaskByNumber(ref)}
                          className="font-mono text-[10px] font-bold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[#263445]">{obs.text}</p>
                </div>
              ))}
            </div>
          )}

          {aiState.explanation.uncertaintyNotes.length > 0 && (
            <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>{aiState.explanation.uncertaintyNotes.join(' • ')}</span>
            </div>
          )}
        </div>
      )}

      {/* Ground-Truth Section 1: What Needs Attention Now? */}
      <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-[#16324F] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#D97706]" />
          <span>
            {isAr
              ? 'ما الذي يتطلب انتباهاً فورياً الآن؟ (مبني على قواعد بيانات حقيقية)'
              : 'What Needs Attention Now? (Evidence-Backed Operational Signals)'}
          </span>
        </h3>

        {deterministicInsights.attentionNow.length === 0 ? (
          <div className="p-4 rounded-lg bg-[#DCFCE7]/40 border border-[#86EFAC] text-xs text-[#166534]">
            {isAr
              ? 'لا توجد تجاوزات SLA أو اختناقات حرجة في النطاق الحالي.'
              : 'No SLA breaches, approaching-deadline warnings, or unassigned bottlenecks in the selected scope.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {deterministicInsights.attentionNow.map((item, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  item.severity === 'critical'
                    ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                <div className="font-bold">
                  {isAr ? item.titleAr : item.titleEn}
                </div>
                <p className="text-[11px] opacity-90">
                  {isAr ? item.detailAr : item.detailEn}
                </p>
                {item.taskRefs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {item.taskRefs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenTaskByNumber(ref)}
                        className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-current/25 hover:underline cursor-pointer"
                      >
                        <span>{ref}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ground-Truth Section 2 & 3: Backlog Aging + Shift Coverage & Repeated Themes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Backlog & Status-Aging Analysis */}
        <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-[#16324F] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#2563EB]" />
            <span>
              {isAr
                ? 'تحليل أعمار المهام المفتوحة (Backlog Aging)'
                : 'Open Backlog Aging Analysis'}
            </span>
          </h3>

          <div className="space-y-2.5 text-xs">
            {[
              {
                labelEn: 'Under 1 hour',
                labelAr: 'أقل من ساعة',
                count: deterministicInsights.agingBuckets.under1h,
                cls: 'bg-[#16A34A]',
              },
              {
                labelEn: '1 – 4 hours',
                labelAr: 'من 1 إلى 4 ساعات',
                count: deterministicInsights.agingBuckets.oneTo4h,
                cls: 'bg-[#2563EB]',
              },
              {
                labelEn: '4 – 24 hours',
                labelAr: 'من 4 إلى 24 ساعة',
                count: deterministicInsights.agingBuckets.fourTo24h,
                cls: 'bg-[#D97706]',
              },
              {
                labelEn: 'Over 24 hours (Stalled)',
                labelAr: 'أكثر من 24 ساعة',
                count: deterministicInsights.agingBuckets.over24h,
                cls: 'bg-[#DC2626]',
              },
            ].map((b) => (
              <div key={b.labelEn} className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#263445] font-medium">
                    {isAr ? b.labelAr : b.labelEn}
                  </span>
                  <span className="font-bold text-[#16324F]">{b.count}</span>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${b.cls}`}
                    style={{ width: `${Math.round((b.count / maxAging) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Repeated Complaint & Request Themes */}
        <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-[#16324F] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#267C83]" />
            <span>
              {isAr
                ? 'الأنماط والشكاوى المتكررة من موديول 2'
                : 'Recurring Module 2 Request & Complaint Themes'}
            </span>
          </h3>

          {deterministicInsights.repeatedThemes.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4">
              {isAr
                ? 'لا توجد أنماط متكررة (مهمتين فأكثر) في النطاق المحدد.'
                : 'No repeated multi-task complaint themes (>= 2 occurrences) in this window.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {deterministicInsights.repeatedThemes.map((th) => (
                <div
                  key={th.theme}
                  className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-bold text-[#16324F]">{th.theme}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {th.sampleTaskRefs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenTaskByNumber(ref)}
                          className="font-mono text-[10px] text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span className="font-bold text-sm text-[#16324F] block">
                      {th.count} {isAr ? 'مهام' : 'tasks'}
                    </span>
                    {th.negativeCount > 0 && (
                      <span className="text-[10px] text-[#DC2626] font-semibold">
                        {th.negativeCount} {isAr ? 'سلبي' : 'negative'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Human-Confirmed Draft Reassignment Recommendations */}
      <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#16324F] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#267C83]" />
              <span>
                {isAr
                  ? 'مسودات مقترحة لتوازن العبء وإعادة الإسناد (تتطلب تأكيد المشرف)'
                  : 'Draft Workload-Balancing Reassignment Suggestions (Human Confirmation Required)'}
              </span>
            </h3>
            <p className="text-xs text-[#64748B]">
              {isAr
                ? 'لا يقوم الذكاء الاصطناعي بتنفيذ أي تعديل تلقائي؛ اضغط للمراجعة والتأكيد عبر بوابة الإدارة.'
                : 'Suggestions never auto-execute. Review and explicitly confirm to dispatch via workflow-gateway.'}
            </p>
          </div>
        </div>

        {draftFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              draftFeedback.type === 'success'
                ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#166534]'
                : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]'
            }`}
          >
            {draftFeedback.message}
          </div>
        )}

        {deterministicInsights.draftReassignments.length === 0 ? (
          <p className="text-xs text-[#64748B] py-3">
            {isAr
              ? 'توزيع المهام الحالية متوازن ولا توجد مسودات إعادة إسناد مقترحة.'
              : 'Current active assignments are balanced; no draft reassignments recommended right now.'}
          </p>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {deterministicInsights.draftReassignments.map((draft) => (
              <div
                key={draft.taskId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTaskByNumber(draft.taskNumber)}
                      className="font-mono font-bold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      {draft.taskNumber}
                    </button>
                    <span className="font-semibold text-[#16324F]">{draft.taskTitle}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
                      {draft.departmentName}
                    </span>
                  </div>
                  <p className="text-[#475569]">
                    {isAr ? draft.reasonAr : draft.reasonEn}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPendingDraft(draft)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 cursor-pointer shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>
                    {isAr
                      ? `مراجعة وتأكيد ← ${draft.suggestedEmployeeName}`
                      : `Review & Reassign → ${draft.suggestedEmployeeName}`}
                  </span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Explicit Human Confirmation Modal for Draft Reassignment */}
      <ConfirmDialog
        isOpen={!!pendingDraft}
        onClose={() => setPendingDraft(null)}
        onConfirm={handleApproveDraftReassignment}
        title={
          isAr ? 'تأكيد بشري لإعادة إسناد المهمة' : 'Confirm Suggested Task Reassignment'
        }
        message={
          pendingDraft
            ? isAr
              ? `هل توافق على إعادة إسناد المهمة (${pendingDraft.taskNumber}) من "${pendingDraft.fromEmployeeName}" إلى "${pendingDraft.suggestedEmployeeName}"؟ سيتم تسجيل القرار باسمك في سجل التدقيق وإرسال إشعار للموظفين.`
              : `Confirm reassigning ${pendingDraft.taskNumber} from "${pendingDraft.fromEmployeeName}" to "${pendingDraft.suggestedEmployeeName}"? Your approval will be logged in the audit trail and both employees will be notified.`
            : ''
        }
        confirmLabel={isAr ? 'موافقة وتنفيذ' : 'Approve & Execute'}
        cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
        isLoading={isExecutingDraft}
      />
    </div>
  );
};

export default AiInsightsPage;
