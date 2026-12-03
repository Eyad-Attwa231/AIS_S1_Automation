import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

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
  className,
}) => {
  const { t } = useLanguage();

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-10 text-center rounded-xl border border-red-200 bg-red-50/50',
        className
      )}
    >
      <div className="p-3 rounded-full bg-red-100 text-danger mb-3">
        <AlertCircle className="w-8 h-8" />
      </div>
      <h4 className="text-base font-semibold text-danger mb-1">
        {title || t('state.error')}
      </h4>
      {message && (
        <p className="text-sm text-text-muted max-w-md mb-4 font-mono bg-white/70 p-2 rounded border border-red-100">
          {message}
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg text-white bg-danger hover:bg-red-700 transition-colors shadow-sm"
        >
          <RotateCcw className="w-4 h-4" />
          {t('state.retry')}
        </button>
      )}
    </div>
  );
};
