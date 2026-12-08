import React from 'react';
import { cn } from '../../lib/utils';

export interface FilterBarProps {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  children,
  actions,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 bg-surface rounded-xl border border-border shadow-sm mb-6',
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-3 flex-1">{children}</div>
      {actions && (
        <div className="flex items-center gap-2 self-end md:self-auto">
          {actions}
        </div>
      )}
    </div>
  );
};
