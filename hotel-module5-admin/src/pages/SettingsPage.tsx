import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  RefreshCw,
  Edit2,
  Power,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clock,
  Shield,
  Layers,
  Sparkles,
  AlertCircle,
  CheckCircle,
  Lock,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { HotelService, HotelServiceCategory } from '../types/database';
import {
  getHotelServices,
  createHotelService,
  updateHotelService,
  toggleHotelServiceActive,
  updateHotelServiceSortOrder,
  deleteHotelService,
  CreateHotelServiceInput,
} from '../services/hotelServices';
import { FilterBar } from '../components/shared/FilterBar';
import { SearchInput } from '../components/shared/SearchInput';
import { StatusBadge } from '../components/shared/StatusBadge';
import { LoadingState } from '../components/shared/LoadingState';
import { EmptyState } from '../components/shared/EmptyState';
import { ErrorState } from '../components/shared/ErrorState';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ServiceFormModal } from '../components/settings/ServiceFormModal';

export const SettingsPage: React.FC = () => {
  const { t, language } = useLanguage();
  const { isAdmin, openLoginModal } = useAuth();

  // Active Tab: 'services' | 'roles'
  const [activeTab, setActiveTab] = useState<'services' | 'roles'>('services');

  // Live Data State
  const [services, setServices] = useState<HotelService[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HotelServiceCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<HotelService | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Confirm Dialogs
  const [deactivateTarget, setDeactivateTarget] = useState<HotelService | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HotelService | null>(null);

  // Fetch live records
  const loadServices = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getHotelServices();
      setServices(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load hotel services';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  // Filtered Services List
  const filteredServices = services.filter((item) => {
    // Category match
    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }
    // Status match
    if (statusFilter === 'active' && !item.is_active) return false;
    if (statusFilter === 'inactive' && item.is_active) return false;

    // Search query match in both English and Arabic
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchEn = (item.name_en || '').toLowerCase().includes(q);
      const matchAr = (item.name_ar || '').toLowerCase().includes(q);
      const matchDescEn = (item.description_en || '').toLowerCase().includes(q);
      const matchDescAr = (item.description_ar || '').toLowerCase().includes(q);
      return matchEn || matchAr || matchDescEn || matchDescAr;
    }

    return true;
  });
  const isServiceListFiltered = !!searchQuery.trim() || categoryFilter !== 'all' || statusFilter !== 'all';

  // Handlers
  const handleOpenCreate = () => {
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    setEditingService(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (service: HotelService) => {
    if (!isAdmin) {
      openLoginModal();
      return;
    }
    setEditingService(service);
    setIsFormModalOpen(true);
  };

  const handleFormSubmit = async (data: CreateHotelServiceInput) => {
    if (!isAdmin) {
      setActionFeedback({
        type: 'error',
        message: 'Permission Denied: Administrator authentication required (profiles.role must be admin).',
      });
      openLoginModal();
      return;
    }

    setIsSubmitting(true);
    setActionFeedback(null);
    try {
      if (editingService) {
        await updateHotelService(editingService.id, data);
        setActionFeedback({
          type: 'success',
          message: `Service "${data.name_en}" updated successfully.`,
        });
      } else {
        await createHotelService(data);
        setActionFeedback({
          type: 'success',
          message: `Service "${data.name_en}" created successfully.`,
        });
      }
      await loadServices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Operation failed';
      setActionFeedback({ type: 'error', message: msg });
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!deactivateTarget) return;

    if (!isAdmin) {
      setActionFeedback({
        type: 'error',
        message: 'Permission Denied: Administrator authentication required to activate or deactivate services.',
      });
      setDeactivateTarget(null);
      openLoginModal();
      return;
    }

    setIsSubmitting(true);
    setActionFeedback(null);
    try {
      const newState = !deactivateTarget.is_active;
      await toggleHotelServiceActive(deactivateTarget.id, newState);
      setActionFeedback({
        type: 'success',
        message: `Service "${deactivateTarget.name_en}" ${newState ? 'activated' : 'deactivated'} successfully.`,
      });
      await loadServices();
      setDeactivateTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Status update failed';
      setActionFeedback({ type: 'error', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    if (!isAdmin) {
      setActionFeedback({
        type: 'error',
        message: 'Permission Denied: Administrator authentication required to delete services.',
      });
      setDeleteTarget(null);
      openLoginModal();
      return;
    }

    setIsSubmitting(true);
    setActionFeedback(null);
    try {
      await deleteHotelService(deleteTarget.id);
      setActionFeedback({
        type: 'success',
        message: `Service "${deleteTarget.name_en}" deleted successfully.`,
      });
      await loadServices();
      setDeleteTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      setActionFeedback({ type: 'error', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveOrder = async (item: HotelService, direction: 'up' | 'down') => {
    if (isSubmitting) return;
    if (isServiceListFiltered) return;
    if (!isAdmin) {
      openLoginModal();
      return;
    }

    const currentIndex = services.findIndex((s) => s.id === item.id);
    if (currentIndex === -1) return;

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= services.length) return;

    const adjacentItem = services[targetIndex];
    setActionFeedback(null);
    setIsSubmitting(true);

    try {
      const tempOrder = item.sort_order ?? currentIndex + 1;
      const targetOrder = adjacentItem.sort_order ?? targetIndex + 1;

      await updateHotelServiceSortOrder(item.id, targetOrder);
      try {
        await updateHotelServiceSortOrder(adjacentItem.id, tempOrder);
      } catch (secondUpdateError) {
        try {
          await updateHotelServiceSortOrder(item.id, tempOrder);
        } catch (rollbackError) {
          const secondMessage = secondUpdateError instanceof Error ? secondUpdateError.message : String(secondUpdateError);
          const rollbackMessage = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
          throw new Error(`Reordering failed: ${secondMessage}. Restoring the original order also failed: ${rollbackMessage}`);
        }
        throw secondUpdateError;
      }

      await loadServices();
      setActionFeedback({
        type: 'success',
        message: `Reordered "${item.name_en}" ${direction}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Reordering failed';
      setActionFeedback({ type: 'error', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getCategoryBadge = (cat: HotelServiceCategory) => {
    switch (cat) {
      case 'service':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            Service
          </span>
        );
      case 'facility':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Facility
          </span>
        );
      case 'policy':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            Policy
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-surface rounded-xl border border-border p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary/10 text-secondary border border-secondary/20">
              hotel_services
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
              {isAdmin ? 'Admin Mode (Active)' : 'Public Preview Mode'}
            </span>
          </div>
          <h2 className="text-xl font-bold text-text-main">
            {t('nav.settings')}
          </h2>
          <p className="text-sm text-text-muted mt-1">
            Manage hotel amenities, facilities, and guest policies. This shared table powers the guest portal and is the knowledge base for the AI Concierge.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={loadServices}
            disabled={isLoading}
            className="p-2 rounded-lg border border-border text-text-muted hover:text-text-main hover:bg-background transition-colors"
            title="Refresh from Supabase"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-white hover:bg-primary-hover shadow-sm transition-colors"
          >
            {isAdmin ? (
              <Plus className="w-4 h-4" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-secondary-light" />
            )}
            <span>
              {language === 'ar'
                ? isAdmin
                  ? 'إضافة خدمة'
                  : 'إضافة خدمة (يتطلب دخول الإدارة)'
                : isAdmin
                ? 'Add Service'
                : 'Add Service (Admin Login)'}
            </span>
          </button>
        </div>
      </div>

      {/* Public Preview Info Banner (when not admin) */}
      {!isAdmin && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-700 flex-shrink-0" />
            <p className="leading-relaxed">
              {language === 'ar'
                ? 'أنت تتصفح حالياً في وضع المعاينة العامة للقراءة فقط. يمكنك استعراض جميع السجلات وتصفيتها، بينما تتطلب عمليات التعديل والتعطيل والإضافة تسجيل الدخول بحساب مسؤول (admin).'
                : 'You are currently in Public Preview (Read-only). You can view and filter all live records. Modifying, deactivating, or creating services requires administrator authentication.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openLoginModal}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#16324F] text-white hover:bg-primary-hover shadow-sm flex-shrink-0 self-start sm:self-auto transition-colors"
          >
            {language === 'ar' ? 'تسجيل دخول الإدارة' : 'Admin Sign In'}
          </button>
        </div>
      )}

      {/* Action Feedback Banner */}
      {actionFeedback && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-danger'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {actionFeedback.type === 'success' ? (
              <CheckCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-success" />
            ) : (
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-danger" />
            )}
            <div>
              <p className="text-xs font-semibold">
                {actionFeedback.type === 'success'
                  ? 'Success / تم بنجاح'
                  : 'Database / RLS Error:'}
              </p>
              <p className="text-xs font-mono mt-0.5">{actionFeedback.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs opacity-60 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('services')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'services'
              ? 'bg-primary text-white shadow-sm'
              : 'text-text-muted hover:bg-surface hover:text-text-main'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Hotel Services & Policies ({services.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'roles'
              ? 'bg-primary text-white shadow-sm'
              : 'text-text-muted hover:bg-surface hover:text-text-main'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span>Role & Access Overview (Read-only)</span>
        </button>
      </div>

      {activeTab === 'services' ? (
        <>
          {/* Filter Bar */}
          <FilterBar
            actions={
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-text-muted mr-1 rtl:mr-0 rtl:ml-1">Status:</span>
                {(['all', 'active', 'inactive'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize transition-colors ${
                      statusFilter === st
                        ? 'bg-secondary text-white'
                        : 'bg-background text-text-muted hover:text-text-main border border-border'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            }
          >
            {/* Search Input */}
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search in English or العربية..."
            />

            {/* Category Pills */}
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Categories' },
                  { id: 'service', label: 'Services' },
                  { id: 'facility', label: 'Facilities' },
                  { id: 'policy', label: 'Policies' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-primary text-white shadow-sm'
                      : 'bg-surface text-text-muted hover:bg-background border border-border'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </FilterBar>

          {/* Table / List View */}
          {isLoading ? (
            <div className="bg-surface rounded-xl border border-border p-12 shadow-sm">
              <LoadingState message="Fetching hotel services from Supabase..." />
            </div>
          ) : error ? (
            <div className="bg-surface rounded-xl border border-border p-8 shadow-sm">
              <ErrorState
                title="Failed to fetch hotel services"
                message={error}
                onRetry={loadServices}
              />
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="bg-surface rounded-xl border border-border p-12 shadow-sm">
              <EmptyState
                title="No hotel services match your filters"
                description={
                  searchQuery || categoryFilter !== 'all' || statusFilter !== 'all'
                    ? 'Try clearing the search query or changing active category filters.'
                    : 'No records exist in the hotel_services table yet.'
                }
                action={{
                  label: 'Add Service',
                  onClick: handleOpenCreate,
                }}
              />
            </div>
          ) : (
            <div className="bg-surface rounded-xl border border-border shadow-sm overflow-hidden">
              <div className="overflow-x-auto w-full">
                <table className="w-full text-left rtl:text-right border-collapse">
                  <thead>
                    <tr className="bg-[#16324F]/5 border-b border-border">
                      <th className="px-4 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider w-16 text-center">
                        Order
                      </th>
                      <th className="px-5 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Category
                      </th>
                      <th className="px-5 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Service Name (EN / AR)
                      </th>
                      <th className="px-5 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Description
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Hours
                      </th>
                      <th className="px-4 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Status
                      </th>
                      <th className="px-5 py-3 text-xs font-semibold text-text-muted uppercase tracking-wider text-end">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm text-text-main">
                    {filteredServices.map((item, index) => (
                      <tr
                        key={item.id}
                        className="hover:bg-background/70 transition-colors group"
                      >
                        {/* Sort Order & Reordering buttons */}
                        <td className="px-4 py-3.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <span className="font-mono text-xs font-bold text-text-muted w-5">
                              {item.sort_order ?? index + 1}
                            </span>
                            <div className="flex flex-col opacity-60 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                disabled={!isAdmin || isSubmitting || isServiceListFiltered || index === 0}
                                onClick={() => handleMoveOrder(item, 'up')}
                                className="p-0.5 hover:text-secondary disabled:opacity-20 disabled:cursor-not-allowed"
                                title={isAdmin ? 'Move Up' : 'Admin login required to reorder'}
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={!isAdmin || isSubmitting || isServiceListFiltered || index === filteredServices.length - 1}
                                onClick={() => handleMoveOrder(item, 'down')}
                                className="p-0.5 hover:text-secondary disabled:opacity-20 disabled:cursor-not-allowed"
                                title={isAdmin ? 'Move Down' : 'Admin login required to reorder'}
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </td>

                        {/* Category */}
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {getCategoryBadge(item.category)}
                        </td>

                        {/* Bilingual Names */}
                        <td className="px-5 py-3.5">
                          <div className="space-y-0.5">
                            <p className="font-bold text-text-main font-english">
                              {item.name_en}
                            </p>
                            <p className="text-xs text-text-muted font-cairo" dir="rtl">
                              {item.name_ar}
                            </p>
                          </div>
                        </td>

                        {/* Description */}
                        <td className="px-5 py-3.5 max-w-xs">
                          <div className="space-y-0.5">
                            <p className="text-xs text-text-main line-clamp-1">
                              {item.description_en || '—'}
                            </p>
                            <p className="text-[11px] text-text-muted line-clamp-1 font-cairo" dir="rtl">
                              {item.description_ar || '—'}
                            </p>
                          </div>
                        </td>

                        {/* Hours */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {item.hours ? (
                            <span className="inline-flex items-center gap-1 text-xs text-text-main font-mono bg-background px-2 py-0.5 rounded border border-border">
                              <Clock className="w-3 h-3 text-secondary" />
                              {item.hours}
                            </span>
                          ) : (
                            <span className="text-xs text-text-muted">—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge status={item.is_active ? 'active' : 'inactive'} />
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-3.5 whitespace-nowrap text-end">
                          <div className="inline-flex items-center gap-1.5">
                            {/* Edit */}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              disabled={!isAdmin}
                              className={`p-1.5 rounded-lg border border-border transition-colors ${
                                isAdmin
                                  ? 'text-text-muted hover:text-primary hover:bg-background'
                                  : 'text-text-muted/40 cursor-not-allowed bg-background/50'
                              }`}
                              title={isAdmin ? 'Edit service details' : 'Admin login required to edit'}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            {/* Toggle Active */}
                            <button
                              type="button"
                              onClick={() => {
                                if (!isAdmin) {
                                  openLoginModal();
                                  return;
                                }
                                setDeactivateTarget(item);
                              }}
                              disabled={!isAdmin}
                              className={`p-1.5 rounded-lg border border-border transition-colors ${
                                !isAdmin
                                  ? 'text-text-muted/40 cursor-not-allowed bg-background/50'
                                  : item.is_active
                                  ? 'text-amber-600 hover:bg-amber-50'
                                  : 'text-green-600 hover:bg-green-50'
                              }`}
                              title={
                                !isAdmin
                                  ? 'Admin login required to change status'
                                  : item.is_active
                                  ? 'Deactivate service'
                                  : 'Activate service'
                              }
                            >
                              <Power className="w-4 h-4" />
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => {
                                if (!isAdmin) {
                                  openLoginModal();
                                  return;
                                }
                                setDeleteTarget(item);
                              }}
                              disabled={!isAdmin}
                              className={`p-1.5 rounded-lg border border-border transition-colors ${
                                isAdmin
                                  ? 'text-text-muted hover:text-danger hover:bg-red-50'
                                  : 'text-text-muted/40 cursor-not-allowed bg-background/50'
                              }`}
                              title={isAdmin ? 'Delete service' : 'Admin login required to delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Table Footer info */}
              <div className="p-4 bg-[#F4F7FA]/50 border-t border-border flex items-center justify-between text-xs text-text-muted">
                <span>
                  Showing <strong className="text-text-main">{filteredServices.length}</strong> of{' '}
                  <strong className="text-text-main">{services.length}</strong> records
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-secondary">
                  <Sparkles className="w-3.5 h-3.5" />
                  Synced with AI Concierge Knowledge Base
                </span>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Tab 2: Role & Access Overview (Read-only) */
        <div className="space-y-4">
          <div className="bg-surface rounded-xl border border-border p-6 shadow-sm">
            <h3 className="text-base font-bold text-text-main mb-2">
              System Roles & Access Overview (Read-only)
            </h3>
            <p className="text-xs text-text-muted leading-relaxed mb-6">
              In accordance with the shared contract, user roles are defined in <code className="bg-background px-1.5 py-0.5 rounded font-mono text-primary">profiles.role</code> and are immutable by users. Role assignments are managed exclusively through backend gateway workflows.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl border border-border bg-[#F4F7FA]/60">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-bold text-sm text-text-main font-mono">admin</span>
                  <StatusBadge status="completed" />
                </div>
                <h4 className="text-xs font-bold text-primary uppercase tracking-wider mb-2">
                  Administrator
                </h4>
                <ul className="text-xs text-text-muted space-y-1.5 list-disc list-inside">
                  <li>Full access to Module 5 (Admin & Management)</li>
                  <li>Direct write permissions on hotel_services via RLS</li>
                  <li>Access to operational KPIs & Daily Reports</li>
                  <li>Invokes AI Insights & Employee Management Gateways</li>
                </ul>
              </div>

              <div className="p-5 rounded-xl border border-border bg-[#F4F7FA]/60">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-bold text-sm text-text-main font-mono">employee</span>
                  <StatusBadge status="in_progress" />
                </div>
                <h4 className="text-xs font-bold text-secondary uppercase tracking-wider mb-2">
                  Staff / Operational Staff
                </h4>
                <ul className="text-xs text-text-muted space-y-1.5 list-disc list-inside">
                  <li>Assigned to Module 3 (Tasks) and Module 4 (Rooms/Shifts)</li>
                  <li>Cannot access Module 5 Admin screens</li>
                  <li>Read access to colleagues, shifts, and hotel_services</li>
                  <li>Updates task statuses and room conditions</li>
                </ul>
              </div>

              <div className="p-5 rounded-xl border border-border bg-[#F4F7FA]/60">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-bold text-sm text-text-main font-mono">guest</span>
                  <StatusBadge status="ready" />
                </div>
                <h4 className="text-xs font-bold text-text-main uppercase tracking-wider mb-2">
                  Hotel Guest
                </h4>
                <ul className="text-xs text-text-muted space-y-1.5 list-disc list-inside">
                  <li>Assigned to Module 1 (Booking) and Module 2 (Requests)</li>
                  <li>Public read access to hotel_services & room catalog</li>
                  <li>Submits service requests & room feedback</li>
                  <li>Interacts with the AI Concierge</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Service Create / Edit Modal */}
      <ServiceFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSubmit={handleFormSubmit}
        initialData={editingService}
        isLoading={isSubmitting}
      />

      {/* Confirm Deactivate / Activate Dialog */}
      <ConfirmDialog
        isOpen={!!deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleConfirmToggleActive}
        title={
          deactivateTarget?.is_active
            ? 'Deactivate Service / تعطيل الخدمة'
            : 'Activate Service / تفعيل الخدمة'
        }
        message={
          deactivateTarget?.is_active
            ? `Are you sure you want to deactivate "${deactivateTarget.name_en}"? Inactive services will not be visible to guests or recommended by the AI Concierge.`
            : `Are you sure you want to activate "${deactivateTarget?.name_en}"? It will become visible in the Guest Portal.`
        }
        confirmLabel={deactivateTarget?.is_active ? 'Deactivate' : 'Activate'}
        isDestructive={deactivateTarget?.is_active}
        isLoading={isSubmitting}
      />

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Hotel Service / حذف الخدمة"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name_en}"? This action cannot be undone.`}
        confirmLabel="Delete"
        isDestructive
        isLoading={isSubmitting}
      />
    </div>
  );
};
