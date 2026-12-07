import { useTranslation } from 'react-i18next'
import { Button } from './Button'

interface ErrorStateProps {
  title?: string
  description?: string
  onRetry?: () => void
}

export function ErrorState({ title, description, onRetry }: ErrorStateProps) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="mb-4 text-5xl">⚠️</div>
      <h3 className="text-lg font-semibold text-danger">{title ?? t('components.error')}</h3>
      <p className="mt-1 text-sm text-muted max-w-sm">{description ?? t('components.errorDescription')}</p>
      {onRetry && (
        <div className="mt-6">
          <Button variant="outline" onClick={onRetry}>{t('components.retry')}</Button>
        </div>
      )}
    </div>
  )
}
