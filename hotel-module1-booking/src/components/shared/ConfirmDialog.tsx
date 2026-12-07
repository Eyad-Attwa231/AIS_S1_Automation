import { useTranslation } from 'react-i18next'
import { Modal } from './Modal'
import { Button } from './Button'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title?: string
  description?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'primary'
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>{cancelLabel ?? t('components.cancel')}</Button>
          <Button variant={variant} onClick={() => { onConfirm(); onClose() }}>{confirmLabel ?? t('components.confirm')}</Button>
        </>
      }
    >
      {typeof description === 'string' ? (
        <p className="text-sm text-muted">{description}</p>
      ) : (
        description
      )}
    </Modal>
  )
}
