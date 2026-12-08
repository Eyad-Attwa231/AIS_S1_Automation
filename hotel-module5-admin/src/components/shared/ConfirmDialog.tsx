import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  isLoading?: boolean;
  confirmDisabled?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel,
  isDestructive = false,
  isLoading = false,
  confirmDisabled = false,
}) => {
  const { t } = useLanguage();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-sm font-medium rounded-lg text-text-main hover:bg-background border border-border transition-colors disabled:opacity-50"
          >
            {cancelLabel || t('action.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading || confirmDisabled}
            className={cn(
              'px-4 py-2 text-sm font-medium rounded-lg text-white shadow-sm transition-colors disabled:opacity-50',
              isDestructive
                ? 'bg-danger hover:bg-red-700'
                : 'bg-primary hover:bg-primary-hover'
            )}
          >
            {isLoading
              ? t('state.loading')
              : confirmLabel || t('action.confirm')}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <div
          className={cn(
            'p-3 rounded-full flex-shrink-0',
            isDestructive ? 'bg-red-100 text-danger' : 'bg-amber-100 text-amber-700'
          )}
        >
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div>
          <h4 className="text-base font-semibold text-text-main mb-1.5">
            {title}
          </h4>
          <p className="text-xs text-text-muted leading-relaxed">
            {message}
          </p>
        </div>
      </div>
    </Modal>
  );
};
