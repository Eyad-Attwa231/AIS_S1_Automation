import React from 'react';
import { Inbox, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  actionText,
  onAction,
  className = '',
}) => {
  const { language } = useLanguage();

  const defaultTitle = language === 'ar' ? 'لا توجد بيانات مطابقة' : 'No records found';
  const defaultDesc =
    language === 'ar'
      ? 'لم يتم العثور على أي نتائج تتطابق مع معايير البحث أو التصفية الحالية.'
      : 'Try adjusting your search query, clearing status filters, or selecting a different category.';

  return (
    <div className={`flex flex-col items-center justify-center py-12 px-6 text-center border-2 border-dashed border-border rounded-xl bg-surface/50 ${className}`}>
      <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-text-muted mb-4 shadow-inner">
        {icon || <Inbox className="w-7 h-7 text-secondary" />}
      </div>
      <h3 className="text-base font-semibold text-text mb-1">{title || defaultTitle}</h3>
      <p className="text-sm text-text-muted max-w-md mb-5">{description || defaultDesc}</p>
      {onAction && (
        <button
          onClick={onAction}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-surface border border-border text-primary hover:bg-slate-50 transition shadow-xs focus:ring-2 focus:ring-secondary/30"
        >
          <RefreshCw className="w-4 h-4 text-secondary" />
          {actionText || (language === 'ar' ? 'إعادة تعيين التصفية' : 'Reset Filters')}
        </button>
      )}
    </div>
  );
};
