import React, { useState } from 'react';
import { ShieldCheck, Lock, Mail, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Modal } from '../shared/Modal';
import { FormInput } from '../shared/FormInput';

export const LoginModal: React.FC = () => {
  const { isLoginModalOpen, closeLoginModal, signIn, isLoading } = useAuth();
  const { t, language } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage(
        language === 'ar'
          ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور'
          : 'Please enter both email and password'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await signIn(email.trim(), password);
      // Reset form
      setEmail('');
      setPassword('');
      closeLoginModal();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isLoginModalOpen}
      onClose={closeLoginModal}
      maxWidth="md"
      title={t('auth.login_title')}
      description={t('auth.login_subtitle')}
    >
      <form onSubmit={handleSubmit} className="space-y-4 pt-2">
        {/* Error Banner */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-danger text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">Authentication Error / خطأ في تسجيل الدخول:</p>
              <p className="font-mono mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Email */}
        <div className="space-y-1">
          <div className="relative">
            <FormInput
              label={t('auth.email')}
              type="email"
              dir="ltr"
              placeholder="admin@hotel.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
            <div className="absolute top-8 right-3 rtl:right-auto rtl:left-3 text-text-muted pointer-events-none">
              <Mail className="w-4 h-4 opacity-50" />
            </div>
          </div>
        </div>

        {/* Password */}
        <div className="space-y-1">
          <div className="relative">
            <FormInput
              label={t('auth.password')}
              type="password"
              dir="ltr"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <div className="absolute top-8 right-3 rtl:right-auto rtl:left-3 text-text-muted pointer-events-none">
              <Lock className="w-4 h-4 opacity-50" />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={closeLoginModal}
            disabled={isSubmitting || isLoading}
            className="px-4 py-2 text-xs font-medium rounded-lg text-text-main hover:bg-background border border-border transition-colors disabled:opacity-50"
          >
            {t('action.cancel')}
          </button>

          <button
            type="submit"
            disabled={isSubmitting || isLoading}
            className="px-5 py-2 text-xs font-semibold rounded-lg text-white bg-primary hover:bg-primary-hover shadow-sm transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                <span>{t('auth.signing_in')}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-secondary-light" />
                <span>{t('auth.sign_in')}</span>
              </>
            )}
          </button>
        </div>

        {/* Security Note */}
        <div className="pt-2 text-center">
          <p className="text-[11px] text-text-muted">
            {language === 'ar'
              ? 'تسجيل الدخول يمنح صلاحيات التعديل والإضافة المعتمدة بحسب profiles.role.'
              : 'Signing in activates administrative mutation privileges according to profiles.role.'}
          </p>
        </div>
      </form>
    </Modal>
  );
};
