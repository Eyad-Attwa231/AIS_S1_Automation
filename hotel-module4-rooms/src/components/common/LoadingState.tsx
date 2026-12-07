import React from 'react';
import { Loader2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface LoadingStateProps {
  message?: string;
  rows?: number;
  type?: 'spinner' | 'skeleton';
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message,
  rows = 4,
  type = 'skeleton',
}) => {
  const { language } = useLanguage();
  const defaultText = language === 'ar' ? 'جاري تحميل البيانات...' : 'Loading operational data...';

  if (type === 'spinner') {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
        <Loader2 className="w-9 h-9 text-secondary animate-spin mb-3" />
        <p className="text-sm font-medium text-text-muted">{message || defaultText}</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3 py-4 animate-pulse">
      <div className="flex items-center justify-between mb-4">
        <div className="h-5 bg-slate-200 rounded w-1/4"></div>
        <div className="h-5 bg-slate-200 rounded w-1/6"></div>
      </div>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex gap-4 items-center p-3 bg-white/70 rounded-lg border border-border">
          <div className="w-10 h-10 bg-slate-200 rounded-md shrink-0"></div>
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-slate-200 rounded w-3/4"></div>
            <div className="h-3 bg-slate-100 rounded w-1/2"></div>
          </div>
          <div className="w-24 h-6 bg-slate-200 rounded-full shrink-0"></div>
          <div className="w-16 h-8 bg-slate-200 rounded-md shrink-0"></div>
        </div>
      ))}
      <p className="text-center text-xs text-text-muted pt-2">{message || defaultText}</p>
    </div>
  );
};
