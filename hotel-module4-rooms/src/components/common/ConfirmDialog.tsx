import React from 'react';
import { AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import { Modal } from './Modal';
import { useLanguage } from '../../context/LanguageContext';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string | React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info' | 'success';
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText,
  cancelText,
  variant = 'warning',
  isLoading = false,
}) => {
  const { language } = useLanguage();

  const getVariantIcon = () => {
    switch (variant) {
      case 'danger':
        return <AlertTriangle className="w-6 h-6 text-rose-600" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6 text-amber-600" />;
      case 'success':
        return <CheckCircle2 className="w-6 h-6 text-emerald-600" />;
      default:
        return <Info className="w-6 h-6 text-secondary" />;
    }
  };

  const getConfirmButtonClasses = () => {
    switch (variant) {
      case 'danger':
        return 'bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-500';
      case 'warning':
        return 'bg-amber-600 hover:bg-amber-700 text-white focus:ring-amber-500';
      case 'success':
        return 'bg-emerald-600 hover:bg-emerald-700 text-white focus:ring-emerald-500';
      default:
        return 'bg-secondary hover:bg-secondary-dark text-white focus:ring-secondary';
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-full bg-slate-100">{getVariantIcon()}</div>
          <span>{title}</span>
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-sm font-medium text-text rounded-lg border border-border bg-white hover:bg-slate-100 transition shadow-xs focus:ring-2 focus:ring-slate-300"
          >
            {cancelText || (language === 'ar' ? 'إلغاء' : 'Cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
            }}
            disabled={isLoading}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition shadow-xs focus:ring-2 flex items-center gap-2 ${getConfirmButtonClasses()}`}
          >
            {isLoading && (
              <span className="w-4 h-4 border-2 border-white/60 border-t-white rounded-full animate-spin" />
            )}
            {confirmText || (language === 'ar' ? 'تأكيد الإجراء' : 'Confirm Action')}
          </button>
        </>
      }
    >
      <div className="text-sm text-text-muted leading-relaxed py-1">{message}</div>
    </Modal>
  );
};
