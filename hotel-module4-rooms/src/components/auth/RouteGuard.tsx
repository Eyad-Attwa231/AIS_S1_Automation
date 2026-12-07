import React from 'react';
import { ShieldAlert, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LoginPage } from '../../pages/LoginPage';
import { LoadingState } from '../common/LoadingState';

export const RouteGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading, isAuthorized, logout } = useAuth();
  const { language, direction } = useLanguage();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <LoadingState
          type="spinner"
          message={
            language === 'ar'
              ? 'التحقق من جلسة العمل والصلاحيات...'
              : 'Verifying session and user role permissions...'
          }
        />
      </div>
    );
  }

  // Not logged in -> Show Login Page
  if (!user) {
    return <LoginPage />;
  }

  // Logged in, but role is NOT allowed
  if (!isAuthorized) {
    return (
      <div
        dir={direction}
        className="min-h-screen bg-background flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full bg-surface rounded-2xl border-2 border-rose-200 shadow-xl p-6 sm:p-8 text-center space-y-5 animate-in zoom-in-95">
          <div className="w-16 h-16 mx-auto rounded-full bg-rose-100 flex items-center justify-center text-rose-600 shadow-inner">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-rose-950">
              {language === 'ar' ? 'غير مصرح بالدخول' : 'Access Denied'}
            </h2>
            <p className="text-xs sm:text-sm text-text-muted mt-2 leading-relaxed">
              {language === 'ar'
                ? 'وحدة عمليات الغرف والورديات (HMS Module 4) مخصصة فقط للحسابات المسجلة بدور employee أو admin في جدول profiles.'
                : 'HMS Module 4 - Room & Shift Operations is strictly restricted to accounts with "employee" or "admin" roles in profiles.'}
            </p>
          </div>

          {/* Current user role info card */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-border text-xs text-start space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-text-muted">Account:</span>
              <span className="font-semibold text-text">{user.email}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-text-muted">Assigned Role:</span>
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold uppercase text-[10px]">
                {user.role} (Restricted)
              </span>
            </div>
          </div>

          {/* Sign Out Action */}
          <div className="pt-2">
            <button
              onClick={() => logout()}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>{language === 'ar' ? 'تسجيل الخروج والتبديل لحساب مصرح' : 'Sign Out & Use Authorized Account'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authorized employee or admin
  return <>{children}</>;
};
