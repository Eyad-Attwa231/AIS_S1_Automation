import React, { useState, useMemo } from 'react';
import {
  Clock,
  Users,
  FileText,
  AlertTriangle,
  RotateCcw,
  Save,
  Printer,
  Sun,
  Sunset,
  Moon,
  Building,
  Briefcase,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SupabaseShift } from '../types/hms';
import {
  formatCairoTime,
  formatCairoDateTime,
  getShiftGroup,
  ShiftGroupPeriod,
} from '../lib/utils';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import { EmptyState } from '../components/common/EmptyState';

export const Shifts: React.FC = () => {
  const {
    realShifts,
    isShiftsLoading,
    shiftsError,
    refreshShifts,
    handoverDraft,
    updateHandoverDraft,
    clearHandoverDraft,
    showToast,
  } = useApp();
  const { t, language } = useLanguage();

  const [activeGroupFilter, setActiveGroupFilter] = useState<'all' | ShiftGroupPeriod>('all');
  const [localSavedNotice, setLocalSavedNotice] = useState(false);

  // Group shifts into Morning, Evening, and Night by start hour in Africa/Cairo time
  const groupedShifts = useMemo(() => {
    const morning: SupabaseShift[] = [];
    const evening: SupabaseShift[] = [];
    const night: SupabaseShift[] = [];

    realShifts.forEach((shift) => {
      const group = getShiftGroup(shift.start_time);
      if (group === 'Morning') morning.push(shift);
      else if (group === 'Evening') evening.push(shift);
      else night.push(shift);
    });

    return { morning, evening, night, total: realShifts.length };
  }, [realShifts]);

  const displayedShifts = useMemo(() => {
    if (activeGroupFilter === 'all') return realShifts;
    if (activeGroupFilter === 'Morning') return groupedShifts.morning;
    if (activeGroupFilter === 'Evening') return groupedShifts.evening;
    return groupedShifts.night;
  }, [realShifts, activeGroupFilter, groupedShifts]);

  const handleDraftChange = (field: keyof typeof handoverDraft, value: string) => {
    updateHandoverDraft({ [field]: value });
    setLocalSavedNotice(false);
  };

  const handleSaveLocal = () => {
    setLocalSavedNotice(true);
    showToast(
      language === 'ar'
        ? 'تم حفظ المسودة في الذاكرة المؤقتة للمتصفح فقط (غير محفوظة في قاعدة البيانات)'
        : 'Draft saved to local session storage only (not saved to database)',
      'info'
    );
    setTimeout(() => setLocalSavedNotice(false), 4000);
  };

  const handlePrintDraft = () => {
    window.print();
  };

  if (isShiftsLoading) {
    return (
      <div className="space-y-6">
        <LoadingState
          rows={6}
          message={
            language === 'ar'
              ? 'جاري جلب الورديات والموظفين من Supabase (بتوقيت القاهرة)...'
              : 'Loading shifts and employees from Supabase (Africa/Cairo time)...'
          }
        />
      </div>
    );
  }

  if (shiftsError) {
    return (
      <div className="space-y-4">
        <ErrorState
          title={
            language === 'ar'
              ? 'فشل جلب الورديات من Supabase'
              : 'Failed to Load Shifts from Supabase'
          }
          message={shiftsError}
          onRetry={refreshShifts}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 1. Shift Schedule & Employee Roster from real Supabase table */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-primary flex items-center gap-2">
              <Clock className="w-5 h-5 text-secondary" />
              <span>
                {language === 'ar'
                  ? 'جدول الورديات (بتوقيت إفريقيا/القاهرة GMT+2)'
                  : 'Duty Shifts (Africa/Cairo Time)'}
              </span>
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              {language === 'ar'
                ? 'بيانات الورديات الحقيقية مرتبطة بجدول الموظفين، الأقسام، والمسميات الوظيفية.'
                : 'Real shifts data joined with employees -> profiles (full_name) and departments (name).'}
            </p>
          </div>

          {/* Grouping Filter Buttons: All, Morning, Evening, Night */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveGroupFilter('all')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                activeGroupFilter === 'all'
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              {language === 'ar' ? 'الكل' : 'All'} ({groupedShifts.total})
            </button>
            <button
              onClick={() => setActiveGroupFilter('Morning')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1 ${
                activeGroupFilter === 'Morning'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'صباحية' : 'Morning'}</span>
              <span>({groupedShifts.morning.length})</span>
            </button>
            <button
              onClick={() => setActiveGroupFilter('Evening')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1 ${
                activeGroupFilter === 'Evening'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Sunset className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'مسائية' : 'Evening'}</span>
              <span>({groupedShifts.evening.length})</span>
            </button>
            <button
              onClick={() => setActiveGroupFilter('Night')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1 ${
                activeGroupFilter === 'Night'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'ليلية' : 'Night'}</span>
              <span>({groupedShifts.night.length})</span>
            </button>
          </div>
        </div>

        {/* Real Shifts List */}
        {displayedShifts.length === 0 ? (
          <div className="bg-surface rounded-2xl border border-border p-6">
            <EmptyState
              title={
                realShifts.length === 0
                  ? language === 'ar'
                    ? 'لا توجد ورديات مسجلة في قاعدة البيانات'
                    : 'Zero Shifts in Supabase'
                  : language === 'ar'
                  ? 'لا توجد ورديات تطابق هذه الفترة'
                  : 'No shifts found for this rotation'
              }
              description={
                realShifts.length === 0
                  ? language === 'ar'
                    ? 'جدول الورديات (shifts) في قاعدة بيانات Supabase فارغ حالياً (0 سجلات).'
                    : 'The "shifts" table in Supabase currently contains 0 records.'
                  : language === 'ar'
                  ? 'لم يتم العثور على أي وردية تبدأ في هذا التوقيت.'
                  : 'No shifts scheduled starting in this hour bracket.'
              }
              icon={<Clock className="w-8 h-8 text-secondary" />}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedShifts.map((shift) => {
              const group = getShiftGroup(shift.start_time);
              const emp = Array.isArray(shift.employees) ? shift.employees[0] : shift.employees;
              const prof = emp?.profiles ? (Array.isArray(emp.profiles) ? emp.profiles[0] : emp.profiles) : null;
              const dept = emp?.departments ? (Array.isArray(emp.departments) ? emp.departments[0] : emp.departments) : null;

              const employeeName = prof?.full_name || 'Unassigned Staff';
              const jobTitle = emp?.job_title || 'Staff Member';
              const departmentName = dept?.name || 'General Operations';

              const groupBadgeColor =
                group === 'Morning'
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : group === 'Evening'
                  ? 'bg-blue-100 text-blue-900 border-blue-300'
                  : 'bg-indigo-100 text-indigo-900 border-indigo-300';

              const GroupIcon =
                group === 'Morning' ? Sun : group === 'Evening' ? Sunset : Moon;

              return (
                <div
                  key={shift.id}
                  className="bg-surface rounded-2xl border border-border shadow-xs overflow-hidden flex flex-col justify-between hover:border-secondary/40 transition"
                >
                  <div className="p-5 space-y-4">
                    {/* Header: Group pill + Time in Africa/Cairo */}
                    <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${groupBadgeColor}`}
                      >
                        <GroupIcon className="w-3.5 h-3.5" />
                        <span>{group} Shift</span>
                      </span>

                      {/* Time Range in Africa/Cairo strictly wrapped in LTR to guarantee Start -> End order */}
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-primary bg-slate-100/80 px-2.5 py-1 rounded-md border border-border select-none"
                      >
                        <span>{formatCairoTime(shift.start_time, language)}</span>
                        <span className="text-slate-400 font-normal">–</span>
                        <span>{formatCairoTime(shift.end_time, language)}</span>
                      </span>
                    </div>

                    {/* Employee Profile Information */}
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-secondary/15 text-secondary flex items-center justify-center font-bold text-sm shrink-0">
                        <User className="w-5 h-5 text-secondary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-primary truncate">
                          {employeeName}
                        </p>
                        <p className="text-xs text-secondary font-semibold flex items-center gap-1 mt-0.5">
                          <Briefcase className="w-3 h-3 shrink-0" />
                          <span className="truncate">{jobTitle}</span>
                        </p>
                        <p className="text-[11px] text-text-muted flex items-center gap-1 mt-0.5">
                          <Building className="w-3 h-3 shrink-0" />
                          <span className="truncate">{departmentName}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Footer: Date in Cairo Time */}
                  <div className="px-5 py-2.5 bg-slate-50 border-t border-border text-[11px] text-text-muted flex items-center justify-between">
                    <span>Cairo Time (GMT+2)</span>
                    <span className="font-medium text-text">
                      {formatCairoDateTime(shift.start_time, language)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Handover Notes Draft Form (Strictly local draft, NOT saved anywhere) */}
      <section className="space-y-4">
        {/* Banner Alert explicitly stating "NOT saved to database" */}
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex items-start gap-3 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs md:text-sm">
            <strong className="font-bold text-amber-900 block mb-0.5 uppercase tracking-wide">
              {language === 'ar'
                ? 'نموذج مسودة تسليم الوردية (مسودة محلية - غير محفوظة في قاعدة البيانات)'
                : 'Shift Handover Form — Local Draft (Not Saved to Database)'}
            </strong>
            <p className="text-amber-800 leading-relaxed">
              {t('handoverDraftNotice')}
            </p>
          </div>
        </div>

        {/* Handover Form Card */}
        <div className="bg-surface rounded-2xl border border-border shadow-xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h4 className="text-lg font-bold text-primary flex items-center gap-2">
                <FileText className="w-5 h-5 text-secondary" />
                <span>{t('handoverTitle')}</span>
              </h4>
              <p className="text-xs text-text-muted mt-0.5">
                {language === 'ar'
                  ? 'ملاحظات تسليم الوردية للمناوبة القادمة - تبقى كمسودة محلية فقط.'
                  : 'Operational handover document for duty transition — local session draft only.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearHandoverDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-text-muted hover:text-text hover:bg-slate-100 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('clearDraft')}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-text hover:bg-slate-100 transition"
                title="Print or export draft"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'طباعة' : 'Print'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveLocal}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg bg-secondary text-white hover:bg-secondary-dark shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('saveDraftLocal')}</span>
              </button>
            </div>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
            {/* Reporting Staff */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {language === 'ar' ? 'الموظف المُسلّم' : 'Reporting Staff Member'}
              </label>
              <input
                type="text"
                value={handoverDraft.reportingPerson}
                onChange={(e) => handleDraftChange('reportingPerson', e.target.value)}
                placeholder="e.g. Duty Supervisor"
                className="w-full py-2.5 px-3 rounded-lg border border-border bg-background text-sm text-text"
              />
            </div>

            {/* Shift Context */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {language === 'ar' ? 'فترة الوردية (بتوقيت القاهرة)' : 'Shift Rotation (Cairo Time)'}
              </label>
              <select
                value={handoverDraft.shiftId}
                onChange={(e) => handleDraftChange('shiftId', e.target.value)}
                className="w-full py-2.5 px-3 rounded-lg border border-border bg-background text-sm font-semibold text-primary"
              >
                <option value="cairo-morning">Morning Shift (06:00 - 14:00)</option>
                <option value="cairo-evening">Evening Shift (14:00 - 22:00)</option>
                <option value="cairo-night">Night Shift (22:00 - 06:00)</option>
              </select>
            </div>

            {/* Key Incidents */}
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {t('keyIncidents')}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.keyIncidents}
                onChange={(e) => handleDraftChange('keyIncidents', e.target.value)}
                placeholder="Record operational disruptions or guest events..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>

            {/* VIP Guests Notes */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {t('vipNotes')}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.vipGuestsNotes}
                onChange={(e) => handleDraftChange('vipGuestsNotes', e.target.value)}
                placeholder="Special attention, diplomatic or VIP guest requests..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>

            {/* Pending Housekeeping */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {t('pendingHkNotes')}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.pendingHousekeeping}
                onChange={(e) => handleDraftChange('pendingHousekeeping', e.target.value)}
                placeholder="Turnaround requests, inspection priorities..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>

            {/* Pending Maintenance */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {t('pendingMaintNotes')}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.pendingMaintenance}
                onChange={(e) => handleDraftChange('pendingMaintenance', e.target.value)}
                placeholder="Follow-up on work orders, equipment repairs..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>

            {/* Cash Discrepancies */}
            <div>
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {t('cashDiscrepancy')}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.cashDiscrepancies}
                onChange={(e) => handleDraftChange('cashDiscrepancies', e.target.value)}
                placeholder="Drawer verification, float balance..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>

            {/* General Notes */}
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
                {language === 'ar' ? 'ملاحظات عامة' : 'General Operational Directives'}
              </label>
              <textarea
                rows={2}
                value={handoverDraft.generalNotes}
                onChange={(e) => handleDraftChange('generalNotes', e.target.value)}
                placeholder="General notes for incoming staff..."
                className="w-full p-3 rounded-lg border border-border bg-background text-sm text-text resize-none focus:ring-2 focus:ring-secondary/30"
              />
            </div>
          </div>

          {/* Footer status message */}
          <div className="pt-3 border-t border-border flex flex-col sm:flex-row items-start sm:items-center justify-between text-xs text-text-muted gap-2">
            <span>
              {language === 'ar' ? 'آخر تعديل للمسودة: ' : 'Draft modified: '}
              {formatCairoDateTime(handoverDraft.timestamp, language)}
            </span>
            <span className="font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
              {t('handoverDraftNotice')}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
