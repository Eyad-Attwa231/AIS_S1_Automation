import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Edit2, LockKeyhole, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { DataTable, type Column } from '../components/shared/DataTable';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ErrorState } from '../components/shared/ErrorState';
import { FilterBar } from '../components/shared/FilterBar';
import { FormInput } from '../components/shared/FormInput';
import { Modal } from '../components/shared/Modal';
import { SearchInput } from '../components/shared/SearchInput';
import { deleteDepartmentSafely, DepartmentHasDependenciesError, fetchDepartmentDirectory, saveDepartment, type DepartmentDirectoryEntry } from '../services/departmentService';

type DepartmentForm = { name: string; description: string };
const emptyForm: DepartmentForm = { name: '', description: '' };

export const DepartmentsPage: React.FC = () => {
  const { isAdmin, openLoginModal } = useAuth();
  const { t } = useLanguage();
  const [rows, setRows] = useState<DepartmentDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DepartmentDirectoryEntry | null>(null);
  const [form, setForm] = useState<DepartmentForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DepartmentDirectoryEntry | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState('');
  const [deleteBlocked, setDeleteBlocked] = useState(false);

  const loadDepartments = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchDepartmentDirectory());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { void loadDepartments(); }, [loadDepartments]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return rows;
    return rows.filter(({ department, employees }) => [
      department.name,
      department.description,
      ...employees.map((employee) => employee.name),
    ].some((value) => value?.toLocaleLowerCase().includes(query)));
  }, [rows, search]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (entry: DepartmentDirectoryEntry) => {
    setEditing(entry);
    setForm({ name: entry.department.name, description: entry.department.description ?? '' });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin || saving) return;
    setSaving(true);
    setFormError(null);
    setFeedback(null);
    try {
      await saveDepartment({ id: editing?.department.id, ...form });
      setFormOpen(false);
      setFeedback({ kind: 'success', message: t(editing ? 'departments.updated' : 'departments.created') });
      await loadDepartments();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : String(saveError);
      setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  const openDelete = (entry: DepartmentDirectoryEntry) => {
    setDeleteTarget(entry);
    setDeleteBlocked(false);
    setDeleteMessage(t('departments.delete_confirm').replace('{name}', entry.department.name));
  };

  const confirmDelete = async () => {
    if (!isAdmin || !deleteTarget || deleteLoading || deleteBlocked) return;
    setDeleteLoading(true);
    try {
      await deleteDepartmentSafely(deleteTarget.department.id);
      setDeleteTarget(null);
      setDeleteBlocked(false);
      setFeedback({ kind: 'success', message: t('departments.deleted') });
      await loadDepartments();
    } catch (deleteError) {
      if (deleteError instanceof DepartmentHasDependenciesError) {
        setDeleteBlocked(true);
        setDeleteMessage(t('departments.delete_dependencies')
          .replace('{employees}', deleteError.employeeCount.toLocaleString())
          .replace('{tasks}', deleteError.taskCount.toLocaleString()));
      } else {
        const reason = deleteError instanceof Error ? deleteError.message : String(deleteError);
        setDeleteMessage(`${t('departments.delete_check_failed')} ${reason}`);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const columns: Column<DepartmentDirectoryEntry>[] = [
    {
      key: 'name',
      header: t('departments.name'),
      render: ({ department }) => <span className="font-semibold">{department.name}</span>,
    },
    {
      key: 'description',
      header: t('departments.description'),
      className: 'whitespace-normal min-w-48',
      render: ({ department }) => department.description || '—',
    },
    {
      key: 'employees',
      header: t('departments.employees'),
      className: 'whitespace-normal min-w-52',
      render: ({ employees }) => employees.length
        ? <div className="flex flex-wrap gap-1.5">{employees.map((employee) => <span key={employee.id} className="rounded-full bg-background border border-border px-2.5 py-1 text-xs">{employee.name || t('departments.unnamed_employee')}</span>)}</div>
        : <span className="text-text-muted">{t('departments.no_employees')}</span>,
    },
    {
      key: 'actions',
      header: t('employees.actions'),
      headerClassName: 'text-end',
      className: 'text-end',
      render: (entry) => <div className="inline-flex items-center gap-2">
        <button type="button" onClick={() => openEdit(entry)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs font-medium text-text-main hover:bg-background">
          <Edit2 className="w-3.5 h-3.5" />{t('action.edit')}
        </button>
        <button type="button" onClick={() => openDelete(entry)} aria-label={`${t('action.delete')} ${entry.department.name}`} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs font-medium text-danger hover:bg-red-50">
          <Trash2 className="w-3.5 h-3.5" />{t('action.delete')}
        </button>
      </div>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">departments + employees + profiles</span>
          </div>
          <h2 className="text-xl font-bold text-text-main">{t('nav.departments')}</h2>
          <p className="text-sm text-text-muted mt-1">{t('departments.subtitle')}</p>
        </div>
        {isAdmin && <div className="flex items-center gap-2 self-start sm:self-auto">
          <button type="button" onClick={() => void loadDepartments()} disabled={loading} aria-label={t('action.refresh')} className="p-2 rounded-lg border border-border text-text-muted hover:text-primary hover:bg-background disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={openAdd} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-hover">
            <Plus className="w-4 h-4" />{t('departments.add')}
          </button>
        </div>}
      </div>

      {!isAdmin ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-amber-900">
          <div className="flex items-start gap-3"><LockKeyhole className="w-5 h-5 mt-0.5 shrink-0" /><div><h3 className="font-semibold">{t('departments.admin_required')}</h3><p className="text-sm mt-1">{t('departments.permission_detail')}</p><button type="button" onClick={openLoginModal} className="mt-3 font-semibold underline underline-offset-2">{t('dashboard.sign_in_to_view')}</button></div></div>
        </div>
      ) : <>
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>{t('departments.mutation_note')}</p>
          <p className="mt-1 text-xs">{t('departments.unsupported_note')}</p>
        </div>
        {feedback && <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${feedback.kind === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{feedback.message}</div>}
        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder={t('departments.search')} />
        </FilterBar>
        {error && !loading ? (
          <div className="bg-surface rounded-xl border border-border p-8 shadow-sm"><ErrorState title={t('departments.read_error')} message={error} onRetry={() => void loadDepartments()} /></div>
        ) : rows.length === 0 && !loading ? (
          <div className="bg-surface rounded-xl border border-border p-8 shadow-sm"><div className="py-4"><div className="mx-auto mb-3 w-14 h-14 rounded-full bg-secondary/10 flex items-center justify-center text-secondary"><Building2 className="w-7 h-7" /></div><h3 className="text-center font-semibold text-text-main">{t('departments.empty_title')}</h3><p className="text-center text-sm text-text-muted mt-1">{t('departments.empty_detail')}</p></div></div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredRows}
            keyExtractor={(entry) => entry.department.id}
            isLoading={loading}
            emptyTitle={t('departments.no_matches')}
            emptyDescription={t('departments.no_matches_detail')}
          />
        )}
      </>}

      <Modal
        isOpen={formOpen && isAdmin}
        onClose={() => { if (!saving) setFormOpen(false); }}
        title={t(editing ? 'departments.edit_title' : 'departments.add_title')}
        description={t('departments.form_description')}
        footer={<>
          <button type="button" onClick={() => setFormOpen(false)} disabled={saving} className="px-4 py-2 text-sm font-medium rounded-lg border border-border text-text-main hover:bg-background disabled:opacity-50">{t('action.cancel')}</button>
          <button type="submit" form="department-form" disabled={saving || !form.name.trim()} className="px-4 py-2 text-sm font-semibold rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-50">{saving ? t('state.loading') : t('action.save')}</button>
        </>}
      >
        <form id="department-form" onSubmit={(event) => void submit(event)} className="space-y-4">
          {formError && <ErrorState title={t('departments.save_error')} message={formError} />}
          <FormInput label={t('departments.name')} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
          <div>
            <label htmlFor="department-description" className="block text-xs font-semibold text-text-main mb-1.5">{t('departments.description')}</label>
            <textarea id="department-description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} rows={4} className="w-full px-3.5 py-2 text-sm bg-surface rounded-lg border border-border text-text-main focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary" />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget && isAdmin}
        onClose={() => { if (!deleteLoading) setDeleteTarget(null); }}
        onConfirm={() => void confirmDelete()}
        title={t('departments.delete_title')}
        message={deleteMessage}
        confirmLabel={t('action.delete')}
        isDestructive
        isLoading={deleteLoading}
        confirmDisabled={deleteBlocked}
      />
    </div>
  );
};
