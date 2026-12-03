import React from 'react';
import { ShieldAlert, LogOut, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { StatusBadge } from '../components/shared/StatusBadge';

export const AccessDeniedPage: React.FC = () => {
  const { user, profile, signOut, isLoading } = useAuth();
  const { t, language, toggleLanguage } = useLanguage();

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

      {/* Main Card */}
      <div className="w-full max-w-lg mx-auto my-auto">
        <div className="bg-surface rounded-2xl border border-border p-8 shadow-md text-center">
          <div className="w-16 h-16 rounded-full bg-red-100 text-danger flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <h2 className="text-xl font-bold text-text-main mb-2">
            {t('auth.access_denied_title')}
          </h2>
          <p className="text-xs text-text-muted leading-relaxed mb-6">
            {t('auth.access_denied_desc')}
          </p>

          {/* Account Details Box */}
          <div className="bg-background rounded-xl p-4 border border-border text-left rtl:text-right space-y-2.5 mb-6 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-text-muted">{t('auth.email')}:</span>
              <span className="font-mono font-semibold text-text-main" dir="ltr">
                {user?.email || '—'}
              </span>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-2">
              <span className="text-text-muted">{t('auth.current_role')}:</span>
              <StatusBadge status={profile?.role || 'unknown'} />
            </div>

            <div className="flex items-center justify-between border-t border-border pt-2">
              <span className="text-text-muted">{t('auth.required_role')}:</span>
              <span className="font-mono font-bold text-primary">admin</span>
            </div>
          </div>

          {/* Sign Out Action */}
          <button
            type="button"
            onClick={signOut}
            disabled={isLoading}
            className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-primary hover:bg-primary-hover shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('auth.sign_in_different')}</span>
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="w-full max-w-md mx-auto text-center text-xs text-text-muted/60 mt-4">
        <p>HMS Graduation Project • Role-Based Access Control Enforcement</p>
      </div>
    </div>
  );
};
