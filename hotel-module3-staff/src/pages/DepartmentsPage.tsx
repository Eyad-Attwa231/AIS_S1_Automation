import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  ShieldCheck,
  Phone,
  Briefcase,
  AlertCircle,
  CalendarClock,
  Lock,
} from 'lucide-react';
import { SearchInput } from '../components/shared/SearchInput';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingState } from '../components/shared/LoadingState';
import { ErrorState } from '../components/shared/ErrorState';
import { Pagination } from '../components/shared/Pagination';
import { taskService } from '../services/taskService';
import type { Department, ShiftRecord, StaffMember } from '../types/module3';
import { formatShiftWindow } from '../utils/shiftUtils';
import { clampPageNumber } from '../utils/urlState';

const STAFF_PAGE_SIZE = 9;

export interface DepartmentsPageProps {
  departments: Department[];
  staffList: StaffMember[];
  shifts?: ShiftRecord[];
  currentUser?: StaffMember | null;
  userRole?: 'employee' | 'admin' | 'guest' | null;
  onDutyStatusChange?: (employeeId: string, isActive: boolean) => void;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  isAr?: boolean;
}

export const DepartmentsPage: React.FC<DepartmentsPageProps> = ({
  departments,
  staffList,
  shifts = [],
  currentUser,
  userRole = 'employee',
  onDutyStatusChange,
  isLoading = false,
  error = null,
  onRefresh,
  isAr = false,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [staffPage, setStaffPage] = useState<number>(1);
  const [localStaffList, setLocalStaffList] = useState<StaffMember[]>(staffList);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [toggleError, setToggleError] = useState<string | null>(null);

  useEffect(() => {
    setLocalStaffList(staffList);
  }, [staffList]);

  // Shared Contract & RLS Rule: Duty toggling (`employees.is_active`) is strictly Admin-only
  const isAdmin = userRole === 'admin';

  const handleToggleDuty = async (staff: StaffMember) => {
    if (!isAdmin || togglingIds[staff.id]) return;

    const previousIsActive = staff.isActive;
    const nextIsActive = !previousIsActive;

    setToggleError(null);
    setTogglingIds((prev) => ({ ...prev, [staff.id]: true }));

    // Instant optimistic UI update
    setLocalStaffList((prev) =>
      prev.map((item) =>
        item.id === staff.id
          ? { ...item, isActive: nextIsActive, isOnDuty: nextIsActive }
          : item
      )
    );

    const res = await taskService.updateEmployeeDutyStatus(
      staff.id,
      nextIsActive,
      userRole
    );

    setTogglingIds((prev) => ({ ...prev, [staff.id]: false }));

    if (!res.success) {
      // Roll back on failure
      setLocalStaffList((prev) =>
        prev.map((item) =>
          item.id === staff.id
            ? { ...item, isActive: previousIsActive, isOnDuty: previousIsActive }
            : item
        )
      );
      const staffDisplayName = isAr ? staff.nameAr || staff.name : staff.name;
      setToggleError(
        isAr
          ? `فشل تحديث حالة الدوام للموظف (${staffDisplayName}): ${res.error || 'خطأ غير معروف'}`
          : `Failed to update duty status for ${staffDisplayName}: ${res.error || 'Unknown error'}`
      );
      return;
    }

    onDutyStatusChange?.(staff.id, nextIsActive);
  };

  const filteredStaff = useMemo(
    () =>
      localStaffList.filter((s) => {
        const matchesDept =
          selectedDeptId === 'ALL' ? true : s.departmentId === selectedDeptId;
        const q = searchTerm.trim().toLowerCase();
        const matchesSearch =
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.nameAr ? s.nameAr.includes(searchTerm) : false) ||
          s.role.toLowerCase().includes(q);
        return matchesDept && matchesSearch;
      }),
    [localStaffList, selectedDeptId, searchTerm]
  );

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / STAFF_PAGE_SIZE));
  const safePage = clampPageNumber(staffPage, filteredStaff.length, STAFF_PAGE_SIZE);

  useEffect(() => {
    if (safePage !== staffPage) setStaffPage(safePage);
  }, [safePage, staffPage]);

  const paginatedStaff = useMemo(() => {
    const start = (safePage - 1) * STAFF_PAGE_SIZE;
    return filteredStaff.slice(start, start + STAFF_PAGE_SIZE);
  }, [filteredStaff, safePage]);

  if (isLoading) {
    return (
      <LoadingState
        message={
          isAr
            ? 'جاري تحميل الأقسام والورديات وقوائم الموظفين...'
            : 'Loading departments, shifts, and employee directory...'
        }
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        title={isAr ? 'تعذر تحميل بيانات الأقسام' : 'Failed to load department directory'}
        message={error}
        onRetry={onRefresh}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Authority & Duty Toggle Policy Banner */}
      <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[#1E40AF]">
              {isAr
                ? 'دليل الأقسام والورديات (إدارة هيكل الأقسام تتبع Module 5، وجداول الورديات من Module 4)'
                : 'Departments & Shift Directory (Module 5 Authority • Module 4 Shifts)'}
            </h4>
            <p className="text-[11px] text-[#1E3A8A] mt-0.5">
              {isAdmin
                ? isAr
                  ? 'صلاحية المشرف مفعلة: يمكنك تبديل حالة توافر الموظفين (On Duty / Off Duty) عبر بوابة الإدارة.'
                  : 'Admin Mode: You can toggle employee duty status (On Duty / Off Duty) via the admin gateway.'
                : isAr
                ? 'ملاحظة الصلاحيات: تعديل حالة التوافر (On Duty / Off Duty) مخصص للمشرفين (Admin) فقط وفق سياسة النظام.'
                : 'Role Policy: Changing On-Duty / Off-Duty availability is restricted to Administrators per hotel security policy.'}
            </p>
          </div>
        </div>

        <span className="text-[10px] font-mono bg-white px-2.5 py-1 rounded border border-[#BFDBFE] text-[#1E40AF] shrink-0">
          {shifts.length > 0
            ? isAr
              ? `${shifts.length} وردية مجدولة`
              : `${shifts.length} Scheduled Shifts`
            : isAr
            ? 'لا توجد ورديات مجدولة حالياً'
            : '0 Active Shift Rows'}
        </span>
      </div>

      {/* Departments Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {departments.length === 0 ? (
          <div className="col-span-full p-6 bg-white rounded-xl border border-[#E2E8F0] text-center text-xs text-[#64748B]">
            {isAr
              ? 'لم يتم العثور على أقسام في قاعدة البيانات.'
              : 'No departments found in the departments table.'}
          </div>
        ) : (
          departments.map((dept) => {
            const isSelected = selectedDeptId === dept.id;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => {
                  setSelectedDeptId((prev) => (prev === dept.id ? 'ALL' : dept.id));
                  setStaffPage(1);
                }}
                className={`text-start p-4 bg-white rounded-xl border transition-all cursor-pointer shadow-xs flex flex-col justify-between ${
                  isSelected
                    ? 'border-[#267C83] ring-2 ring-[#267C83]/20 bg-[#F4F7FA]/40'
                    : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                }`}
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#16324F] text-white">
                      {dept.code || dept.name.substring(0, 3).toUpperCase()}
                    </span>
                    <span className="text-xs font-semibold text-[#267C83]">
                      {dept.openTasksCount ?? 0} {isAr ? 'مهام نشطة' : 'open tasks'}
                    </span>
                  </div>

                  <h4 className="text-sm font-bold text-[#16324F] mb-1">
                    {isAr ? dept.nameAr || dept.name : dept.name}
                  </h4>
                  <p className="text-[11px] text-[#64748B] line-clamp-2">
                    {isAr ? dept.descriptionAr || dept.description : dept.description}
                  </p>
                </div>

                <div className="w-full mt-4 pt-3 border-t border-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {dept.staffCount ?? 0} {isAr ? 'نشط' : 'active'}
                      {shifts.length > 0 && (
                        <span className="text-[#16A34A] font-semibold ms-1">
                          • {dept.onShiftCount ?? 0} {isAr ? 'في وردية' : 'on shift'}
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="text-[10px] text-[#267C83] font-semibold">
                    {isSelected
                      ? isAr
                        ? '✓ المختار'
                        : 'Selected'
                      : isAr
                      ? 'تصفية'
                      : 'Filter'}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Staff Directory per Department */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {isAr ? 'دليل موظفي الفندق وحالة الورديات' : 'Hotel Staff & Shift Availability Directory'}
              </h3>
              <p className="text-xs text-[#64748B]">
                {selectedDeptId === 'ALL'
                  ? isAr
                    ? 'عرض جميع الموظفين في كافة الأقسام'
                    : 'Showing all employees across all departments'
                  : isAr
                  ? `عرض موظفي القسم المختار (${
                      departments.find((d) => d.id === selectedDeptId)?.name || ''
                    })`
                  : `Filtered by department: ${
                      departments.find((d) => d.id === selectedDeptId)?.name || ''
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <SearchInput
                value={searchTerm}
                onChange={(v) => {
                  setSearchTerm(v);
                  setStaffPage(1);
                }}
                placeholder={
                  isAr
                    ? 'بحث بالاسم أو المسمى الوظيفي...'
                    : 'Search staff by name or job title...'
                }
                className="w-64"
              />
            </div>
          </div>

          {toggleError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] text-xs text-[#DC2626] flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{toggleError}</span>
              </div>
              <button
                type="button"
                onClick={() => setToggleError(null)}
                className="text-[11px] font-semibold underline hover:no-underline cursor-pointer shrink-0"
              >
                {isAr ? 'إغلاق' : 'Dismiss'}
              </button>
            </div>
          )}

          {paginatedStaff.length === 0 ? (
            <EmptyState
              title={isAr ? 'لم يتم العثور على موظفين' : 'No staff found'}
              description={
                isAr
                  ? 'لا يوجد موظفون يطابقون القسم المختار أو كلمة البحث الحالية.'
                  : 'No employees match the selected department or current search keyword.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {paginatedStaff.map((staff) => {
                const isToggling = Boolean(togglingIds[staff.id]);
                const isSelf = Boolean(
                  currentUser &&
                    ((currentUser.id && staff.id === currentUser.id) ||
                      (currentUser.profileId && staff.profileId === currentUser.profileId))
                );
                const staffDisplayName = isAr ? staff.nameAr || staff.name : staff.name;
                const shiftStatus = staff.shiftStatus || 'unscheduled';

                return (
                  <div
                    key={staff.id}
                    className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/50 hover:bg-white hover:border-[#CBD5E1] transition-all text-xs space-y-2.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-[#16324F] truncate">
                          {staffDisplayName}
                          {isSelf && (
                            <span className="ms-1.5 text-[10px] font-medium text-[#267C83]">
                              {isAr ? '(أنت)' : '(You)'}
                            </span>
                          )}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                            staff.isActive
                              ? 'bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]'
                              : 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              staff.isActive ? 'bg-[#16A34A]' : 'bg-[#64748B]'
                            }`}
                            aria-hidden="true"
                          />
                          {staff.isActive
                            ? isAr
                              ? 'في الخدمة'
                              : 'On Duty'
                            : isAr
                            ? 'خارج الخدمة'
                            : 'Off Duty'}
                        </span>
                      </div>

                      <div className="text-[#64748B] flex items-center gap-1.5 mt-0.5">
                        <Briefcase className="w-3.5 h-3.5 text-[#94A3B8]" />
                        <span>{staff.role}</span>
                      </div>

                      <div className="text-[11px] text-[#267C83] font-medium mt-1">
                        {staff.departmentName}
                      </div>

                      {/* Module 4 Shift Status Pill */}
                      <div className="mt-2 pt-2 border-t border-[#F1F5F9] flex items-center gap-1.5 text-[11px]">
                        <CalendarClock className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                        {shiftStatus === 'on_shift' && staff.currentShift ? (
                          <span className="text-[#166534] font-semibold">
                            {isAr ? 'وردية حالية: ' : 'Current Shift: '}
                            {formatShiftWindow(staff.currentShift, isAr)}
                          </span>
                        ) : staff.nextShift ? (
                          <span className="text-[#92400E]">
                            {isAr ? 'الوردية القادمة: ' : 'Next Shift: '}
                            {formatShiftWindow(staff.nextShift, isAr)}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">
                            {isAr ? 'لا توجد وردية مجدولة' : 'No scheduled shift window'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
                      {staff.phone ? (
                        <div className="text-[11px] text-[#64748B] flex items-center gap-1 font-mono truncate">
                          <Phone className="w-3 h-3 text-[#94A3B8] shrink-0" />
                          <span className="truncate">{staff.phone}</span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#94A3B8]">
                          {isAr ? 'إدارة الدوام' : 'Duty Control'}
                        </span>
                      )}

                      {isAdmin ? (
                        <div className="flex items-center gap-2 shrink-0 ms-auto">
                          <span className="text-[10px] font-medium text-[#64748B]">
                            {isToggling
                              ? isAr
                                ? 'جاري الحفظ...'
                                : 'Saving...'
                              : staff.isActive
                              ? isAr
                                ? 'نشط'
                                : 'Active'
                              : isAr
                              ? 'متوقف'
                              : 'Inactive'}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={staff.isActive}
                            aria-label={
                              isAr
                                ? `تبديل حالة الدوام للموظف ${staffDisplayName}`
                                : `Toggle duty status for ${staffDisplayName}`
                            }
                            disabled={isToggling}
                            onClick={() => void handleToggleDuty(staff)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#267C83]/30 ${
                              staff.isActive ? 'bg-[#16A34A]' : 'bg-[#CBD5E1]'
                            } ${isToggling ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                                staff.isActive
                                  ? 'translate-x-4 rtl:-translate-x-4'
                                  : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] text-[#94A3B8] ms-auto"
                          title={
                            isAr
                              ? 'تبديل حالة الدوام مخصص للمشرفين فقط'
                              : 'Duty status is managed by administrators'
                          }
                        >
                          <Lock className="w-3 h-3" />
                          <span>{isAr ? 'بإدارة المشرف' : 'Admin managed'}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredStaff.length}
          pageSize={STAFF_PAGE_SIZE}
          onPageChange={setStaffPage}
          isAr={isAr}
        />
      </div>
    </div>
  );
};

export default DepartmentsPage;
