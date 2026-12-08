import React, { useState } from 'react';
import { ShieldCheck, Lock, Mail, AlertCircle, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { FormInput } from '../components/shared/FormInput';

export const LoginPage: React.FC = () => {
  const { signIn } = useAuth();
  const { t, language, toggleLanguage } = useLanguage();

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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Top Bar: Language Switcher */}
      <div className="w-full max-w-6xl mx-auto flex justify-end">
        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-background shadow-sm transition-colors"
        >
          <Globe className="w-4 h-4 text-secondary" />
          <span>{language === 'en' ? 'العربية' : 'English'}</span>
        </button>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md mx-auto my-auto">
        <div className="bg-surface rounded-2xl border border-border p-8 shadow-md">
          {/* Brand Header */}
          <div className="text-center mb-8">
            <div className="w-14 h-14 rounded-2xl bg-primary text-white flex items-center justify-center mx-auto mb-4 shadow-sm">
              <ShieldCheck className="w-8 h-8 text-secondary-light" />
            </div>
            <h1 className="text-xl font-bold text-text-main tracking-tight">
              {t('app.title')}
            </h1>
            <p className="text-xs font-semibold text-secondary mt-1 uppercase tracking-wider">
              {t('app.module')}
            </p>
            <p className="text-xs text-text-muted mt-2">
              {t('auth.login_subtitle')}
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-danger text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">Authentication Error / خطأ في تسجيل الدخول:</p>
                <p className="font-mono mt-0.5">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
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

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-primary hover:bg-primary-hover shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  <span>{t('auth.signing_in')}</span>
                </>
              ) : (
                <span>{t('auth.sign_in')}</span>
              )}
            </button>
          </form>

          {/* Security Notice */}
          <div className="mt-6 pt-5 border-t border-border text-center">
            <p className="text-[11px] text-text-muted leading-relaxed">
              {language === 'ar'
                ? 'الدخول مخصص فقط للمسؤولين المعتمدين. يتم فحص الدور المسجل في profiles.role فور تسجيل الدخول لمنح صلاحيات الموديول 5.'
                : 'Access restricted to authorized personnel. Role permissions are verified against profiles.role to grant Module 5 administrative access.'}
            </p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="w-full max-w-md mx-auto text-center text-xs text-text-muted/60 mt-4">
        <p>HMS Graduation Project • Module 5 Admin Portal</p>
      </div>
    </div>
  );
};
