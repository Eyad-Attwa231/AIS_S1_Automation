import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Clock,
  Download,
  Info,
  PieChart,
  TrendingUp,
  Users,
} from 'lucide-react';
import { DataTable } from '../shared/DataTable';
import type { Column } from '../shared/DataTable';
import type {
  Department,
  ShiftRecord,
  StaffMember,
  TaskItem,
  TaskLifecycleEvent,
} from '../../types/module3';
import {
  computeOperationalAnalytics,
  type AnalyticsWindowKey,
  type NeutralStaffThroughputRow,
} from '../../utils/operationalAnalysis';
import { clampPageNumber } from '../../utils/urlState';

const STAFF_TABLE_PAGE_SIZE = 6;

const formatDurationMs = (ms: number | null, isAr: boolean): string => {
  if (ms === null || Number.isNaN(ms)) return '—';
  if (ms < 60_000) return isAr ? '< 1 د' : '< 1m';
  const totalMins = Math.round(ms / 60_000);
  if (totalMins < 60) return isAr ? `${totalMins} د` : `${totalMins}m`;
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (m > 0) return isAr ? `${h} س ${m} د` : `${h}h ${m}m`;
  return isAr ? `${h} س` : `${h}h`;
};

const escapeCsvCell = (value: string | number | null | undefined): string => {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export interface OperationalAnalyticsSectionProps {
  tasks: TaskItem[];
  departments: Department[];
  staffList: StaffMember[];
  shifts: ShiftRecord[];
  auditEvents?: TaskLifecycleEvent[];
  nowMs: number;
  isAr: boolean;
}

export const OperationalAnalyticsSection: React.FC<OperationalAnalyticsSectionProps> = ({
  tasks,
  departments,
  staffList,
  shifts,
  auditEvents = [],
  nowMs,
  isAr,
}) => {
  const [windowKey, setWindowKey] = useState<AnalyticsWindowKey>('30d');
  const [staffPage, setStaffPage] = useState(1);

  const snapshot = useMemo(
    () =>
      computeOperationalAnalytics({
        tasks,
        departments,
        staffList,
        shifts,
        auditEvents,
        windowKey,
        nowMs,
        isAr,
      }),
    [tasks, departments, staffList, shifts, auditEvents, windowKey, nowMs, isAr]
  );

  const showActiveWorkCard =
    snapshot.resolutionBreakdown.activeWorkSampleSize > 0 || auditEvents.length > 0;

  const maxDeptTotal = Math.max(
    1,
    ...snapshot.departmentVolumes.map((d) => d.openCount + d.completedInWindow)
  );

  const handleExportCsv = () => {
    const headers = [
      'Department',
      'Open Tasks',
      'Overdue Open Tasks',
      'Completed In Window',
      'Window',
      'Timezone',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...snapshot.departmentVolumes.map((d) =>
        [
          d.departmentName,
          d.openCount,
          d.overdueOpenCount,
          d.completedInWindow,
          windowKey,
          snapshot.displayTimeZone,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `m3-operational-analytics-${windowKey}-${new Date(nowMs).toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const staffTotalPages = Math.max(
    1,
    Math.ceil(snapshot.staffSummary.length / STAFF_TABLE_PAGE_SIZE)
  );
  const safeStaffPage = clampPageNumber(
    staffPage,
    snapshot.staffSummary.length,
    STAFF_TABLE_PAGE_SIZE
  );
  const pagedStaffSummary = snapshot.staffSummary.slice(
    (safeStaffPage - 1) * STAFF_TABLE_PAGE_SIZE,
    safeStaffPage * STAFF_TABLE_PAGE_SIZE
  );

  const staffColumns: Column<NeutralStaffThroughputRow>[] = [
    {
      key: 'employeeName',
      header: isAr ? 'الموظف' : 'Staff Member',
      render: (r) => (
        <div>
          <span className="font-semibold text-xs text-[#16324F]">{r.employeeName}</span>
          <span className="block text-[11px] text-[#64748B]">{r.departmentName}</span>
        </div>
      ),
    },
    {
      key: 'shiftStatus',
      header: isAr ? 'الخدمة والوردية' : 'Duty & Shift',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              r.isActive
                ? 'bg-[#DCFCE7] text-[#166534]'
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}
          >
            {r.isActive ? (isAr ? 'نشط' : 'On Duty') : isAr ? 'متوقف' : 'Off Duty'}
          </span>
          <span className="text-[#64748B]">
            •{' '}
            {r.shiftStatus === 'on_shift'
              ? isAr
                ? 'في وردية'
                : 'On Shift'
              : r.shiftStatus === 'off_shift'
              ? isAr
                ? 'خارج وردية'
                : 'Off Shift'
              : isAr
              ? 'غير مجدول'
              : 'Unscheduled'}
          </span>
        </div>
      ),
    },
    {
      key: 'weightedWorkload',
      header: isAr ? 'العبء النشط الموزون' : 'Active Weighted Load',
      render: (r) => (
        <span className="text-xs font-semibold text-[#16324F]">
          {r.weightedWorkload} {isAr ? 'نقطة' : 'pts'}{' '}
          <span className="text-[11px] font-normal text-[#64748B]">
            ({r.assignedOpenCount} {isAr ? 'مسندة' : 'assigned'}, {r.inProgressCount}{' '}
            {isAr ? 'تنفيذ' : 'active'})
          </span>
        </span>
      ),
    },
    {
      key: 'completedInWindow',
      header: isAr ? 'مكتملة في الفترة' : 'Completed in Window',
      align: 'end',
      render: (r) => (
        <span className="inline-flex items-center justify-center min-w-8 px-2.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#16324F] text-xs font-bold">
          {r.completedInWindow}
        </span>
      ),
    },
  ];

  return (
    <div className="bg-white rounded-xl p-5 border border-[#E2E8F0] shadow-xs space-y-6">
      {/* Header & Time Window Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#16324F]/10 text-[#16324F] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#16324F]">
              {isAr
                ? 'التحليلات التشغيلية ومؤشرات الالتزام بالـ SLA (Admin Analytics)'
                : 'Operational Analytics & SLA Compliance Charts (Admin)'}
            </h3>
            <p className="text-xs text-[#64748B]">
              {isAr
                ? `المنطقة الزمنية للعرض: ${snapshot.displayTimeZone} • جميع النسب تعرض حجم العينة الفعلي (n)`
                : `Display Timezone: ${snapshot.displayTimeZone} • All rates report explicit sample size (n)`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] p-0.5 bg-[#F8FAFC]"
            role="group"
            aria-label={isAr ? 'فلتر الفترة الزمنية' : 'Analytics time window'}
          >
            <Calendar className="w-3.5 h-3.5 text-[#64748B] ms-2 me-1 shrink-0" />
            {(
              [
                { key: 'today', labelEn: 'Today', labelAr: 'اليوم' },
                { key: '7d', labelEn: '7 Days', labelAr: '7 أيام' },
                { key: '30d', labelEn: '30 Days', labelAr: '30 يوم' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setWindowKey(opt.key);
                  setStaffPage(1);
                }}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  windowKey === opt.key
                    ? 'bg-white text-[#16324F] shadow-xs'
                    : 'text-[#64748B] hover:text-[#16324F]'
                }`}
              >
                {isAr ? opt.labelAr : opt.labelEn}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#16324F] text-white hover:bg-[#16324F]/90 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Resolution Time & Lead Time vs Active Work Time Summary Cards */}
      <div
        className={`grid grid-cols-1 ${
          showActiveWorkCard ? 'md:grid-cols-3' : 'md:grid-cols-2'
        } gap-4`}
      >
        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>
              {isAr
                ? 'زمن الإنجاز الكلي (Lead Time: الإنشاء ← الإغلاق)'
                : 'Creation-to-Completion Lead Time'}
            </span>
            <Clock className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="text-lg font-bold text-[#16324F]">
            {formatDurationMs(snapshot.resolutionBreakdown.avgLeadTimeMs, isAr)}
          </div>
          <p className="text-[11px] text-[#64748B]">
            {isAr
              ? `الوسيط: ${formatDurationMs(
                  snapshot.resolutionBreakdown.medianLeadTimeMs,
                  true
                )} • العينة n = ${snapshot.resolutionBreakdown.leadTimeSampleSize}`
              : `Median: ${formatDurationMs(
                  snapshot.resolutionBreakdown.medianLeadTimeMs,
                  false
                )} • Sample n = ${snapshot.resolutionBreakdown.leadTimeSampleSize}`}
          </p>
        </div>

        {showActiveWorkCard && (
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>
                {isAr
                  ? 'زمن العمل الفعلي (Active Work: التنفيذ ← الإغلاق)'
                  : 'Active Work Time (in_progress → completed)'}
              </span>
              <TrendingUp className="w-4 h-4 text-[#267C83]" />
            </div>
            <div className="text-lg font-bold text-[#16324F]">
              {formatDurationMs(snapshot.resolutionBreakdown.avgActiveWorkMs, isAr)}
            </div>
            <p className="text-[11px] text-[#64748B]">
              {snapshot.resolutionBreakdown.activeWorkSampleSize > 0
                ? isAr
                  ? `محسوب من سجل التدقيق (n = ${snapshot.resolutionBreakdown.activeWorkSampleSize})`
                  : `Measured via audit events (n = ${snapshot.resolutionBreakdown.activeWorkSampleSize})`
                : isAr
                ? 'لا توجد انتقالات تنفيذ مكتملة في النطاق (n = 0)'
                : 'No completed in-progress transitions in window (n = 0)'}
            </p>
          </div>
        )}

        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>
              {isAr ? 'معدل الالتزام بالـ SLA في الفترة' : 'Window SLA Compliance Rate'}
            </span>
            <PieChart className="w-4 h-4 text-[#16A34A]" />
          </div>
          <div className="text-lg font-bold text-[#16324F]">
            {snapshot.overallSlaRatePct !== null ? `${snapshot.overallSlaRatePct}%` : '—'}
          </div>
          <p className="text-[11px] text-[#64748B]">
            {isAr
              ? `${snapshot.overallSlaCompliant} ملتزمة من أصل n = ${snapshot.overallSlaEvaluated} مهمة مكتملة بموعد استحقاق`
              : `${snapshot.overallSlaCompliant} on-time of n = ${snapshot.overallSlaEvaluated} completed tasks with due_at`}
          </p>
        </div>
      </div>

      {/* Charts Grid: 1) Volume by Dept + 2) SLA Compliance Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Chart 1: Task Volume by Department */}
        <div className="p-4 rounded-xl border border-[#E2E8F0] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#16324F]">
              {isAr ? 'حجم المهام حسب القسم' : 'Task Volume by Department'}
            </h4>
            <div className="flex items-center gap-3 text-[10px] text-[#64748B]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
                {isAr ? 'مفتوحة' : 'Open'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
                {isAr ? 'متأخرة' : 'Overdue'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                {isAr ? 'مكتملة' : 'Completed'}
              </span>
            </div>
          </div>

          {snapshot.departmentVolumes.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">
              {isAr ? 'لا توجد بيانات أقسام.' : 'No department volume data.'}
            </p>
          ) : (
            <div className="space-y-3">
              {snapshot.departmentVolumes.map((dept) => {
                const openPct = Math.round((dept.openCount / maxDeptTotal) * 100);
                const compPct = Math.round((dept.completedInWindow / maxDeptTotal) * 100);
                return (
                  <div key={dept.departmentId} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#263445] truncate">
                        {dept.departmentName}
                      </span>
                      <span className="text-[11px] text-[#64748B] shrink-0">
                        {dept.openCount} {isAr ? 'مفتوحة' : 'open'}
                        {dept.overdueOpenCount > 0 && (
                          <span className="text-[#DC2626] font-bold ms-1">
                            ({dept.overdueOpenCount} {isAr ? 'متأخرة' : 'overdue'})
                          </span>
                        )}{' '}
                        • {dept.completedInWindow} {isAr ? 'مكتملة' : 'done'}
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden flex">
                      <div
                        className="bg-[#2563EB] h-full transition-all"
                        style={{ width: `${openPct}%` }}
                        title={`Open: ${dept.openCount}`}
                      />
                      <div
                        className="bg-[#16A34A] h-full transition-all"
                        style={{ width: `${compPct}%` }}
                        title={`Completed: ${dept.completedInWindow}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chart 2: SLA Compliance Trend */}
        <div className="p-4 rounded-xl border border-[#E2E8F0] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#16324F]">
              {isAr ? 'اتجاه الالتزام بمهلة الـ SLA' : 'SLA Compliance Trend'}
            </h4>
            <span className="text-[10px] text-[#64748B]">
              {isAr ? 'المكتملة في الموعد ÷ المقيّمة (n)' : 'completed_at <= due_at / evaluated (n)'}
            </span>
          </div>

          <div className="h-36 flex items-end justify-between gap-1.5 pt-4 px-1 border-b border-[#E2E8F0]">
            {snapshot.slaTrend.map((b) => {
              const heightPct = b.complianceRatePct !== null ? Math.max(8, b.complianceRatePct) : 6;
              const barCls =
                b.complianceRatePct === null
                  ? 'bg-[#E2E8F0]'
                  : b.complianceRatePct >= 80
                  ? 'bg-[#16A34A]'
                  : b.complianceRatePct >= 50
                  ? 'bg-[#D97706]'
                  : 'bg-[#DC2626]';

              return (
                <div
                  key={b.dateKey}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0"
                  title={`${b.label}: ${
                    b.complianceRatePct !== null ? `${b.complianceRatePct}%` : 'No sample'
                  } (n=${b.evaluatedCount})`}
                >
                  <span className="text-[9px] font-bold text-[#475569]">
                    {b.complianceRatePct !== null ? `${b.complianceRatePct}%` : '—'}
                  </span>
                  <div
                    className={`w-full max-w-7 rounded-t-md transition-all ${barCls}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-[#64748B]">
            {snapshot.slaTrend.map((b) => (
              <div key={b.dateKey} className="flex-1 text-center truncate">
                <div>{b.label}</div>
                <div className="text-[9px] text-[#94A3B8]">n={b.evaluatedCount}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Chart 3: Module 2 Complaint / Request Category Distribution */}
      <div className="p-4 rounded-xl border border-[#E2E8F0] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-[#16324F]">
            {isAr
              ? 'توزيع طلبات وشكاوى النزلاء المصنفة من موديول 2'
              : 'Module 2 Guest Request & Complaint Distribution'}
          </h4>
          <span className="text-[11px] text-[#64748B]">
            {isAr
              ? `مرتبطة بموديول 2: n = ${snapshot.linkedRequestTaskCount} • مهام تشغيلية داخلية: ${snapshot.unlinkedOperationalTaskCount}`
              : `M2-linked tasks: n = ${snapshot.linkedRequestTaskCount} • Unlinked internal tasks: ${snapshot.unlinkedOperationalTaskCount}`}
          </span>
        </div>

        {snapshot.categoryDistribution.length === 0 ? (
          <p className="text-xs text-[#64748B] py-3">
            {isAr
              ? 'لا توجد مهام مرتبطة بطلبات النزلاء في هذه الفترة الزمنية.'
              : 'No Module 2 guest-request linked tasks in the selected time window.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {snapshot.categoryDistribution.map((cat) => (
              <div
                key={cat.category}
                className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between font-bold text-[#16324F]">
                  <span className="uppercase">{cat.category}</span>
                  <span>
                    {cat.count} ({cat.sharePct}%)
                  </span>
                </div>
                <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#267C83] rounded-full"
                    style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                  />
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {cat.negativeSentimentCount > 0 ? (
                    <span className="text-[#DC2626] font-medium">
                      {cat.negativeSentimentCount}{' '}
                      {isAr ? 'بانطباع سلبي' : 'negative sentiment'}
                    </span>
                  ) : (
                    <span>{isAr ? 'بدون شكاوى سلبية' : '0 negative sentiment'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Neutral Staff Workload & Throughput Summary */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-[#16324F] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#267C83]" />
            <span>
              {isAr
                ? 'ملخص توزيع الأعباء والإنجاز للموظفين (عرض تشغيلي محايد)'
                : 'Neutral Staff Workload & Window Throughput Summary'}
            </span>
          </h4>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
            <Info className="w-3.5 h-3.5" />
            <span>
              {isAr
                ? 'مرتب أبجدياً حسب القسم — لا يُستخدم للتصنيف الشخصي أو العقوبات'
                : 'Sorted alphabetically by department — operational capacity only, no HR rankings'}
            </span>
          </span>
        </div>

        <DataTable
          columns={staffColumns}
          data={pagedStaffSummary}
          keyExtractor={(r) => r.employeeId}
          currentPage={safeStaffPage}
          totalPages={staffTotalPages}
          totalItems={snapshot.staffSummary.length}
          pageSize={STAFF_TABLE_PAGE_SIZE}
          onPageChange={setStaffPage}
          isAr={isAr}
          className="shadow-none"
        />
      </div>
    </div>
  );
};

export default OperationalAnalyticsSection;
