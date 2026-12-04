import React, { useEffect, useState } from 'react';
import type { TaskStatus } from '../../types/task';
import {
  evaluateSlaState,
  isTerminalTaskStatus,
  type SlaBadgeVariant,
} from '../../utils/taskLifecycle';

export interface SlaBadgeProps {
  dueAt?: string | null;
  createdAt?: string | null;
  status: TaskStatus | string;
  now?: number;
  isAr?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const VARIANT_CLASSES: Record<SlaBadgeVariant, string> = {
  green: 'bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]',
  amber: 'bg-[#FEF3C7] text-[#D97706] border-[#FCD34D]',
  red: 'bg-[#FEE2E2] text-[#DC2626] border-[#FCA5A5]',
};

const SIZE_CLASSES: Record<'sm' | 'md', string> = {
  sm: 'text-xs px-2 py-0.5',
  md: 'text-xs px-2.5 py-1',
};

// Module-level shared 1-second ticker so all mounted SLA countdowns share a single interval
let sharedNow = Date.now();
let sharedIntervalId: ReturnType<typeof setInterval> | null = null;
const clockListeners = new Set<(nextNow: number) => void>();

function ensureSharedTicker() {
  if (sharedIntervalId !== null) return;
  sharedNow = Date.now();
  sharedIntervalId = setInterval(() => {
    sharedNow = Date.now();
    clockListeners.forEach((listener) => listener(sharedNow));
  }, 1000);
}

function cleanupSharedTicker() {
  if (clockListeners.size === 0 && sharedIntervalId !== null) {
    clearInterval(sharedIntervalId);
    sharedIntervalId = null;
  }
}

/**
 * Subscribe to the shared 1-second SLA clock.
 * All components using this hook share one global interval that cleans up when no subscribers remain.
 */
export function useSlaClock(enabled = true): number {
  const [now, setNow] = useState<number>(() =>
    sharedIntervalId === null ? Date.now() : sharedNow
  );

  useEffect(() => {
    if (!enabled) return;

    const handleTick = (nextNow: number) => {
      setNow(nextNow);
    };

    clockListeners.add(handleTick);
    ensureSharedTicker();

    return () => {
      clockListeners.delete(handleTick);
      cleanupSharedTicker();
    };
  }, [enabled]);

  return now;
}

export const SlaBadge: React.FC<SlaBadgeProps> = ({
  dueAt,
  createdAt,
  status,
  now,
  isAr = false,
  size = 'sm',
  className = '',
}) => {
  const isClosed = isTerminalTaskStatus(status);
  const fallbackNow = useSlaClock(now === undefined && !isClosed && Boolean(dueAt));
  const currentNow = now ?? fallbackNow;

  const evaluated = evaluateSlaState(dueAt, createdAt, status, currentNow, isAr);
  if (!evaluated) {
    return null;
  }

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium border whitespace-nowrap transition-colors ${VARIANT_CLASSES[evaluated.variant]} ${SIZE_CLASSES[size]} ${className}`}
      title={evaluated.label}
    >
      {evaluated.label}
    </span>
  );
};

export default SlaBadge;
