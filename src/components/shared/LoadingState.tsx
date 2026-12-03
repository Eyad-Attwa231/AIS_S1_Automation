import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export interface LoadingStateProps {
  message?: string;
  className?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ message, className }) => {
  const { t } = useLanguage();

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-12 text-center text-text-muted',
        className
      )}
    >
      <div className="w-10 h-10 border-4 border-[#16324F]/20 border-t-primary rounded-full animate-spin mb-4" />
      <p className="text-sm font-medium">{message || t('state.loading')}</p>
    </div>
  );
};
