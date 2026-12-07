import { useTranslation } from 'react-i18next'

type StatusValue =
  | 'completed' | 'confirmed' | 'ready' | 'resolved' | 'available' | 'checked_out'
  | 'pending' | 'new'
  | 'in_progress' | 'processing' | 'assigned' | 'classified' | 'cleaning' | 'checked_in'
  | 'cancelled' | 'urgent' | 'maintenance'
  | 'dirty'
  | 'occupied'
  | string

interface StatusBadgeProps {
  status: StatusValue
  className?: string
}

function getStatusClasses(status: string): string {
  const green = ['completed', 'confirmed', 'ready', 'resolved', 'available', 'checked_out']
  const amber = ['pending', 'new']
  const blue  = ['in_progress', 'processing', 'assigned', 'classified', 'cleaning', 'checked_in']
  const red   = ['cancelled', 'urgent', 'maintenance']

  if (green.includes(status)) return 'bg-success/10 text-success'
  if (amber.includes(status)) return 'bg-warning/10 text-warning'
  if (blue.includes(status))  return 'bg-info/10 text-info'
  if (red.includes(status))   return 'bg-danger/10 text-danger'
  if (status === 'dirty')     return 'bg-orange-100 text-orange-700'
  if (status === 'occupied')  return 'bg-primary/10 text-primary'
  return 'bg-muted/10 text-muted'
}

export function StatusBadge({ status, className = '' }: StatusBadgeProps) {
  const { t } = useTranslation()
  const label = t(`status.${status}`, { defaultValue: status })

  return (
    <span
      className={[
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
        getStatusClasses(status),
        className,
      ].join(' ')}
    >
      {label}
    </span>
  )
}
