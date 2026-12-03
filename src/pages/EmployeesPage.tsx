import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, LockKeyhole, Plus, Power, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { DataTable, type Column } from '../components/shared/DataTable';
import { FilterBar } from '../components/shared/FilterBar';
import { FormInput } from '../components/shared/FormInput';
import { Modal } from '../components/shared/Modal';
import { SearchInput } from '../components/shared/SearchInput';
import { SelectField, type SelectOption } from '../components/shared/SelectField';
import { StatusBadge } from '../components/shared/StatusBadge';
import { createEmployee, fetchEmployeeDirectory, setEmployeeStatus, updateEmployee, type EmployeeDirectoryEntry } from '../services/employeeService';

type StatusFilter = 'all' | 'active' | 'inactive';
type EmployeeFormState = {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  jobTitle: string;
  departmentId: string;
};

const emptyForm: EmployeeFormState = {
  email: '',
  password: '',
  fullName: '',
  phone: '',
  jobTitle: '',
  departmentId: '',
};

export const EmployeesPage: React.FC = () => {
  const { isAdmin, openLoginModal } = useAuth();
  const { t } = useLanguage();
  const [employees, setEmployees] = useState<EmployeeDirectoryEntry[]>([]);
  const [departmentOptions, setDepartmentOptions] = useState<SelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [formMode, setFormMode] = useState<'add' | 'edit' | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeDirectoryEntry | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusTarget, setStatusTarget] = useState<EmployeeDirectoryEntry | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const loadEmployees = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchEmployeeDirectory();
      setEmployees(result.employees);
      setDepartmentOptions([
        { value: 'all', label: t('employees.all_departments') },
        ...result.departments.map((department) => ({ value: department.id, label: department.name })),
      ]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, t]);

  useEffect(() => { void loadEmployees(); }, [loadEmployees]);

  useEffect(() => {
    if (!isAdmin) return;
    let lastRefreshAt = Date.now();
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshAt < 1000) return;
      lastRefreshAt = now;
      void loadEmployees();
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
    };
  }, [isAdmin, loadEmployees]);

  const filteredEmployees = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return employees.filter((entry) => {
      if (statusFilter === 'active' && !entry.employee.is_active) return false;
      if (statusFilter === 'inactive' && entry.employee.is_active) return false;
      if (departmentFilter !== 'all' && entry.employee.department_id !== departmentFilter) return false;
      if (!query) return true;
      return [
        entry.profile?.full_name,
        entry.profile?.phone,
        entry.employee.job_title,
        entry.department?.name,
      ].some((value) => value?.toLocaleLowerCase().includes(query));
    });
  }, [employees, search, statusFilter, departmentFilter]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const pageRows = filteredEmployees.slice((page - 1) * pageSize, page * pageSize);

  const openAddForm = () => {
    setEditingEmployee(null);
    setForm(emptyForm);
    setFormError(null);
    setFormMode('add');
  };

  const openEditForm = (entry: EmployeeDirectoryEntry) => {
    setEditingEmployee(entry);
    setForm({
      email: '',
      password: '',
      fullName: entry.profile?.full_name ?? '',
      phone: entry.profile?.phone ?? '',
      jobTitle: entry.employee.job_title ?? '',
      departmentId: entry.employee.department_id ?? '',
    });
    setFormError(null);
    setFormMode('edit');
  };

  const submitEmployee = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin || !formMode || submitting) return;
    setSubmitting(true);
    setFormError(null);
    setFeedback(null);
    try {
      const fullName = form.fullName.trim();
      const phone = form.phone.trim() || null;
      const jobTitle = form.jobTitle.trim();
      const departmentId = form.departmentId || null;
      if (!fullName || !jobTitle) throw new Error(t('employees.required_fields'));

      if (formMode === 'add') {
        if (!form.email.trim() || !form.password) throw new Error(t('employees.credentials_required'));
        await createEmployee({
          email: form.email.trim(),
          password: form.password,
          full_name: fullName,
          phone,
          job_title: jobTitle,
          department_id: departmentId,
        });
      } else if (editingEmployee) {
        await updateEmployee({
          employee_id: editingEmployee.employee.id,
          full_name: fullName,
          phone,
          job_title: jobTitle,
          department_id: departmentId,
        });
      } else {
        throw new Error(t('employees.employee_missing'));
      }

      setFormMode(null);
      setForm(emptyForm);
      setFeedback({ kind: 'success', message: t(formMode === 'add' ? 'employees.created' : 'employees.updated') });
      await loadEmployees();
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmStatusChange = async () => {
    if (!isAdmin || !statusTarget || statusLoading) return;
    setStatusLoading(true);
    setStatusError(null);
    setFeedback(null);
    try {
      const isActive = !statusTarget.employee.is_active;
      await setEmployeeStatus({ employee_id: statusTarget.employee.id, is_active: isActive });
      setStatusTarget(null);
      setFeedback({ kind: 'success', message: t(isActive ? 'employees.activated' : 'employees.deactivated') });
      await loadEmployees();
    } catch (statusError) {
      setStatusError(statusError instanceof Error ? statusError.message : String(statusError));
    } finally {
      setStatusLoading(false);
    }
  };

  const columns: Column<EmployeeDirectoryEntry>[] = [
    {
      key: 'name',
      header: t('employees.name'),
      render: (entry) => <span className="font-semibold">{entry.profile?.full_name || t('employees.unnamed')}</span>,
    },
    {
      key: 'phone',
      header: t('employees.phone'),
      render: (entry) => <span dir="ltr" className="inline-block">{entry.profile?.phone || '—'}</span>,
    },
    {
      key: 'department',
      header: t('employees.department'),
      render: (entry) => entry.department?.name ?? t('employees.no_department'),
    },
    {
      key: 'job_title',
      header: t('employees.job_title'),
      render: (entry) => entry.employee.job_title || '—',
    },
    {
      key: 'status',
      header: t('employees.status'),
      render: (entry) => <StatusBadge status={entry.employee.is_active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: t('employees.actions'),
      className: 'text-end',
      headerClassName: 'text-end',
      render: (entry) => <div className="inline-flex items-center gap-2">
        <button type="button" onClick={() => openEditForm(entry)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs font-medium text-text-main hover:bg-background">
          <Edit2 className="w-3.5 h-3.5" />{t('action.edit')}
        </button>
        <button type="button" onClick={() => { setStatusError(null); setStatusTarget(entry); }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs font-medium text-text-muted hover:bg-background">
          <Power className="w-3.5 h-3.5" />{entry.employee.is_active ? t('employees.deactivate') : t('employees.activate')}
        </button>
      </div>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">employees + profiles + departments</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">manage_employee</span>
          </div>
          <h2 className="text-xl font-bold text-text-main">{t('nav.employees')}</h2>
          <p className="text-sm text-text-muted mt-1">{t('employees.subtitle')}</p>
        </div>
        {isAdmin && <div className="flex items-center gap-2 self-start sm:self-auto">
          <button type="button" onClick={() => void loadEmployees()} disabled={loading} aria-label={t('action.refresh')} className="p-2 rounded-lg border border-border text-text-muted hover:text-primary hover:bg-background disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={openAddForm} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-hover">
            <Plus className="w-4 h-4" />{t('employees.add')}
          </button>
        </div>}
      </div>

      {!isAdmin ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900">
          <div className="flex items-start gap-3"><LockKeyhole className="w-5 h-5 mt-0.5 shrink-0" /><div className="flex-1"><h3 className="font-semibold">{t('employees.admin_required')}</h3><p className="text-sm mt-1">{t('employees.permission_detail')}</p><button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button></div></div>
        </div>
      ) : <>
        {feedback && <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${feedback.kind === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{feedback.message}</div>}

        <FilterBar>
          <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t('employees.search')} />
          <SelectField
            aria-label={t('employees.status_filter')}
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value as StatusFilter); setPage(1); }}
            options={[
              { value: 'all', label: t('employees.all_statuses') },
              { value: 'active', label: t('status.active') },
              { value: 'inactive', label: t('status.inactive') },
            ]}
            className="min-w-[10rem]"
          />
          <SelectField
            aria-label={t('employees.department_filter')}
            value={departmentFilter}
            onChange={(event) => { setDepartmentFilter(event.target.value); setPage(1); }}
            options={departmentOptions.length ? departmentOptions : [{ value: 'all', label: t('employees.all_departments') }]}
            className="min-w-[12rem]"
          />
        </FilterBar>

        <DataTable
          columns={columns}
          data={pageRows}
          keyExtractor={(entry) => entry.employee.id}
          isLoading={loading}
          error={error}
          onRetry={() => void loadEmployees()}
          emptyTitle={employees.length ? t('employees.no_matches') : t('employees.no_records')}
          emptyDescription={employees.length ? t('employees.no_matches_detail') : t('employees.no_records_detail')}
          currentPage={filteredEmployees.length ? page : undefined}
          totalPages={filteredEmployees.length > pageSize ? totalPages : undefined}
          onPageChange={setPage}
        />
        {!loading && !error && employees.length > 0 && <p className="text-xs text-text-muted text-end">{t('employees.showing')} {pageRows.length.toLocaleString()} {t('employees.of')} {filteredEmployees.length.toLocaleString()}</p>}
      </>}

      <EmployeeFormModal
        isOpen={formMode !== null}
        mode={formMode ?? 'add'}
        employeeName={editingEmployee?.profile?.full_name ?? ''}
        form={form}
        onFormChange={setForm}
        onSubmit={submitEmployee}
        error={formError}
        isSubmitting={submitting}
        departmentOptions={departmentOptions.filter((option) => option.value !== 'all')}
        onClose={() => { if (!submitting) setFormMode(null); }}
        t={t}
      />

      <ConfirmDialog
        isOpen={!!statusTarget}
        onClose={() => { if (!statusLoading) { setStatusTarget(null); setStatusError(null); } }}
        onConfirm={() => void confirmStatusChange()}
        title={statusTarget?.employee.is_active ? t('employees.deactivate_title') : t('employees.activate_title')}
        message={statusError
          ? `${t(statusTarget?.employee.is_active ? 'employees.deactivate_confirm' : 'employees.activate_confirm')} ${statusError}`
          : t(statusTarget?.employee.is_active ? 'employees.deactivate_confirm' : 'employees.activate_confirm')}
        confirmLabel={t(statusTarget?.employee.is_active ? 'employees.deactivate' : 'employees.activate')}
        isDestructive={!!statusTarget?.employee.is_active}
        isLoading={statusLoading}
      />
    </div>
  );
};

const EmployeeFormModal: React.FC<{
  isOpen: boolean;
  mode: 'add' | 'edit';
  employeeName: string;
  form: EmployeeFormState;
  onFormChange: (value: EmployeeFormState) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  error: string | null;
  isSubmitting: boolean;
  departmentOptions: SelectOption[];
  onClose: () => void;
  t: (key: string) => string;
}> = ({ isOpen, mode, employeeName, form, onFormChange, onSubmit, error, isSubmitting, departmentOptions, onClose, t }) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    maxWidth="lg"
    title={mode === 'add' ? t('employees.add_title') : t('employees.edit_title')}
    description={mode === 'edit' ? employeeName : t('employees.form_description')}
    footer={<>
      <button type="button" onClick={onClose} disabled={isSubmitting} className="px-4 py-2 text-sm font-medium rounded-lg text-text-main hover:bg-background border border-border disabled:opacity-50">{t('action.cancel')}</button>
      <button type="submit" form="employee-form" disabled={isSubmitting} className="px-4 py-2 text-sm font-semibold rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-50">{isSubmitting ? t('state.loading') : t('action.save')}</button>
    </>}
  >
    <form id="employee-form" onSubmit={onSubmit} className="space-y-4">
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {mode === 'add' && <>
          <FormInput label={t('employees.email')} type="email" value={form.email} onChange={(event) => onFormChange({ ...form, email: event.target.value })} autoComplete="email" required />
          <FormInput label={t('employees.initial_password')} type="password" value={form.password} onChange={(event) => onFormChange({ ...form, password: event.target.value })} autoComplete="new-password" required />
        </>}
        <FormInput label={t('employees.name')} value={form.fullName} onChange={(event) => onFormChange({ ...form, fullName: event.target.value })} autoComplete="name" required />
        <FormInput label={t('employees.phone')} type="tel" dir="ltr" value={form.phone} onChange={(event) => onFormChange({ ...form, phone: event.target.value })} autoComplete="tel" />
        <FormInput label={t('employees.job_title')} value={form.jobTitle} onChange={(event) => onFormChange({ ...form, jobTitle: event.target.value })} required />
        <SelectField label={t('employees.department')} value={form.departmentId} onChange={(event) => onFormChange({ ...form, departmentId: event.target.value })} options={[{ value: '', label: t('employees.select_department') }, ...departmentOptions]} />
      </div>
    </form>
  </Modal>
);
