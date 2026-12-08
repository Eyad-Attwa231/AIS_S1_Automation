import React from 'react';
import { FolderOpen } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  icon?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  icon,
  className,
}) => {
  const { t } = useLanguage();

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-12 text-center rounded-xl border-2 border-dashed border-border bg-surface/50',
        className
      )}
    >
      <div className="p-4 rounded-full bg-background text-text-muted mb-4">
        {icon || <FolderOpen className="w-8 h-8" />}
      </div>
      <h4 className="text-base font-semibold text-text-main mb-1">
        {title || t('state.empty')}
      </h4>
      {description && (
        <p className="text-sm text-text-muted max-w-sm mb-4">
          {description}
        </p>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-lg text-white bg-primary hover:bg-primary-hover shadow-sm transition-colors"
        >
          {action.label}
        </button>
      )}
    </div>
  );
};
