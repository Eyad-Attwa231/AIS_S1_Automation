import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  onRetry,
  className = '',
}) => {
  const { language } = useLanguage();

  const defaultTitle = language === 'ar' ? 'حدث خطأ في تحميل البيانات' : 'Failed to load operational records';
  const defaultMsg =
    language === 'ar'
      ? 'تعذر جلب البيانات المطلوبة من النظام. يرجى التحقق من الاتصال وإعادة المحاولة.'
      : 'An unexpected issue occurred while querying records. Please retry or contact system administration.';

  return (
    <div className={`p-6 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 flex flex-col items-center text-center justify-center my-4 ${className}`}>
      <div className="w-12 h-12 rounded-full bg-rose-100 flex items-center justify-center text-rose-600 mb-3 shadow-xs">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h4 className="text-base font-semibold mb-1 text-rose-950">{title || defaultTitle}</h4>
      <p className="text-sm text-rose-700 max-w-md mb-4">{message || defaultMsg}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs md:text-sm font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition shadow-xs focus:ring-2 focus:ring-rose-400"
        >
          <RefreshCw className="w-4 h-4 animate-spin-reverse" />
          {language === 'ar' ? 'إعادة المحاولة' : 'Retry Query'}
        </button>
      )}
    </div>
  );
};
