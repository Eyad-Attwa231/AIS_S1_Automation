import React, { useState, useEffect } from 'react';
import { Modal } from '../shared/Modal';
import { FormInput } from '../shared/FormInput';
import { SelectField } from '../shared/SelectField';
import { HotelService, HotelServiceCategory } from '../../types/database';
import { CreateHotelServiceInput } from '../../services/hotelServices';
import { useLanguage } from '../../context/LanguageContext';
import { AlertCircle } from 'lucide-react';

export interface ServiceFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateHotelServiceInput) => Promise<void>;
  initialData?: HotelService | null;
  isLoading?: boolean;
}

export const ServiceFormModal: React.FC<ServiceFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isLoading = false,
}) => {
  const { t } = useLanguage();

  const [category, setCategory] = useState<HotelServiceCategory>('service');
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [descEn, setDescEn] = useState('');
  const [descAr, setDescAr] = useState('');
  const [hours, setHours] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [isActive, setIsActive] = useState<boolean>(true);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      setCategory(initialData.category);
      setNameEn(initialData.name_en || '');
      setNameAr(initialData.name_ar || '');
      setDescEn(initialData.description_en || '');
      setDescAr(initialData.description_ar || '');
      setHours(initialData.hours || '');
      setSortOrder(String(initialData.sort_order ?? 1));
      setIsActive(initialData.is_active ?? true);
    } else {
      setCategory('service');
      setNameEn('');
      setNameAr('');
      setDescEn('');
      setDescAr('');
      setHours('');
      setSortOrder('1');
      setIsActive(true);
    }
    setErrors({});
    setSubmitError(null);
  }, [initialData, isOpen]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!nameEn.trim()) {
      newErrors.nameEn = 'English name is required / الاسم بالإنجليزية مطلوب';
    }
    if (!nameAr.trim()) {
      newErrors.nameAr = 'Arabic name is required / الاسم بالعربية مطلوب';
    }
    if (!category) {
      newErrors.category = 'Category is required / الفئة مطلوبة';
    }
    const parsedSortOrder = Number(sortOrder);
    if (!sortOrder.trim() || !Number.isSafeInteger(parsedSortOrder) || parsedSortOrder < 1) {
      newErrors.sortOrder = t('settings.sort_order_error');
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!validate()) return;

    try {
      await onSubmit({
        category,
        name_en: nameEn.trim(),
        name_ar: nameAr.trim(),
        description_en: descEn.trim() || undefined,
        description_ar: descAr.trim() || undefined,
        hours: hours.trim() || undefined,
        sort_order: Number(sortOrder),
        is_active: isActive,
      });
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An error occurred during save';
      setSubmitError(message);
    }
  };

  const categoryOptions = [
    { value: 'service', label: 'Service / خدمة' },
    { value: 'facility', label: 'Facility / مرفق' },
    { value: 'policy', label: 'Policy / سياسة فندقية' },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? 'Edit Hotel Service / تعديل خدمة' : 'Add Hotel Service / إضافة خدمة'}
      description="Manage hotel services, facilities, and policies used across the system and by the AI Concierge."
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {submitError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-danger text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">Operation Rejected / فشلت العملية:</p>
              <p className="font-mono mt-0.5 break-all">{submitError}</p>
            </div>
          </div>
        )}

        {/* Category & Hours */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SelectField
            label="Category / الفئة"
            value={category}
            onChange={(e) => setCategory(e.target.value as HotelServiceCategory)}
            options={categoryOptions}
            error={errors.category}
            required
          />

          <FormInput
            label="Operating Hours / ساعات العمل"
            placeholder="e.g. 07:00 - 23:00 or 24/7"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </div>

        {/* English Section (Inter / LTR) */}
        <div className="p-4 rounded-xl border border-border bg-[#F4F7FA]/60 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h4 className="text-xs font-bold text-text-main uppercase tracking-wider">
              English Details (LTR)
            </h4>
            <span className="text-[10px] text-text-muted font-mono">Font: Inter</span>
          </div>

          <FormInput
            label="Service Name (English)"
            placeholder="e.g. Fine Dining Restaurant"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            error={errors.nameEn}
            dir="ltr"
            required
          />

          <div>
            <label className="block text-xs font-semibold text-text-main mb-1.5">
              Description (English)
            </label>
            <textarea
              dir="ltr"
              rows={2}
              value={descEn}
              onChange={(e) => setDescEn(e.target.value)}
              placeholder="e.g. Breakfast, lunch and dinner served daily."
              className="w-full px-3.5 py-2 text-sm bg-surface rounded-lg border border-border text-text-main placeholder:text-text-muted/60 focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary transition-all"
            />
          </div>
        </div>

        {/* Arabic Section (Cairo / RTL) */}
        <div className="p-4 rounded-xl border border-border bg-[#F4F7FA]/60 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h4 className="text-xs font-bold text-text-main uppercase tracking-wider font-cairo">
              البيانات بالعربية (RTL)
            </h4>
            <span className="text-[10px] text-text-muted font-mono">Font: Cairo</span>
          </div>

          <FormInput
            label="اسم الخدمة (بالعربية)"
            placeholder="مثال: مطعم الفندق الرئيسي"
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            error={errors.nameAr}
            dir="rtl"
            className="font-cairo text-right"
            required
          />

          <div>
            <label className="block text-xs font-semibold text-text-main mb-1.5 font-cairo text-right">
              الوصف (بالعربية)
            </label>
            <textarea
              dir="rtl"
              rows={2}
              value={descAr}
              onChange={(e) => setDescAr(e.target.value)}
              placeholder="مثال: تقديم وجبات الإفطار والغداء والعشاء يوميًا."
              className="w-full px-3.5 py-2 text-sm bg-surface rounded-lg border border-border text-text-main placeholder:text-text-muted/60 focus:outline-none focus:ring-2 focus:ring-secondary/20 focus:border-secondary transition-all font-cairo text-right"
            />
          </div>
        </div>

        {/* Sort Order & Status */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <FormInput
            label="Sort Order / ترتيب العرض"
            type="number"
            min={1}
            step={1}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            error={errors.sortOrder}
            helperText="Controls appearance order in Guest Portal & AI Concierge"
          />

          <div className="flex items-center gap-3 pt-4">
            <input
              type="checkbox"
              id="is_active_toggle"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 text-primary rounded border-border focus:ring-secondary"
            />
            <label
              htmlFor="is_active_toggle"
              className="text-xs font-semibold text-text-main cursor-pointer"
            >
              Active Service / خدمة نشطة ومتاحة
            </label>
          </div>
        </div>

        {/* Form Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-medium rounded-lg text-text-main hover:bg-background border border-border transition-colors disabled:opacity-50"
          >
            {t('action.cancel')}
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="px-5 py-2 text-xs font-semibold rounded-lg text-white bg-primary hover:bg-primary-hover shadow-sm transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {isLoading ? t('state.loading') : t('action.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
