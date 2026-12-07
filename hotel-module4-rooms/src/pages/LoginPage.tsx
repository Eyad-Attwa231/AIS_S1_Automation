import React, { useState } from 'react';
import {
  Building2,
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  Database,
  Languages,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export const LoginPage: React.FC = () => {
  const { login, isLoading } = useAuth();
  const { language, toggleLanguage, direction } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!email.trim() || !password.trim()) {
      setErrorMessage(
        language === 'ar'
          ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور'
          : 'Please enter both email and password'
      );
      return;
    }

    setSubmitting(true);
    const res = await login(email.trim(), password);
    setSubmitting(false);

    if (!res.success) {
      setErrorMessage(
        res.error ||
          (language === 'ar'
            ? 'فشل تسجيل الدخول. يرجى التحقق من صحة البيانات.'
            : 'Authentication failed. Please verify credentials.')
      );
    }
  };

  return (
    <div
      dir={direction}
      className="min-h-screen bg-background flex flex-col justify-center items-center p-4 selection:bg-secondary selection:text-white"
    >
      {/* Top Bar with Language Toggle & Supabase Auth Badge */}
      <div className="w-full max-w-md flex items-center justify-between mb-4">
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white border border-border text-primary shadow-2xs">
          <Database className="w-3.5 h-3.5 text-secondary" />
          <span>Supabase Auth</span>
        </div>

        <button
          onClick={toggleLanguage}
          type="button"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white border border-border text-primary hover:bg-slate-50 transition shadow-2xs"
          aria-label="Toggle language"
        >
          <Languages className="w-3.5 h-3.5 text-secondary" />
          <span>{language === 'en' ? 'العربية' : 'English'}</span>
        </button>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md bg-surface rounded-2xl border border-border shadow-lg p-6 sm:p-8">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-[#16324F] to-[#267C83] flex items-center justify-center text-white shadow-md mb-3">
            <Building2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-primary tracking-tight">
            {language === 'ar' ? 'نظام إدارة الفنادق - الوحدة 4' : 'HMS Module 4'}
          </h1>
          <p className="text-xs sm:text-sm text-text-muted mt-1 font-medium">
            {language === 'ar'
              ? 'عمليات الغرف والورديات • بوابة تسجيل الدخول'
              : 'Room & Shift Operations • Staff Portal'}
          </p>
        </div>

        {/* Error Alert Box */}
        {errorMessage && (
          <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold block mb-0.5">
                {language === 'ar' ? 'خطأ في المصادقة أو الصلاحيات:' : 'Authentication Error:'}
              </span>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        {/* Email/Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
              {language === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-text-muted">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@hms-hotel.com"
                required
                autoComplete="email"
                className="w-full ps-9 pe-3 py-2.5 rounded-xl border border-border bg-background/50 text-sm text-text placeholder-text-muted/60 focus:outline-hidden focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1.5">
              {language === 'ar' ? 'كلمة المرور' : 'Password'}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-text-muted">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
                className="w-full ps-9 pe-10 py-2.5 rounded-xl border border-border bg-background/50 text-sm text-text placeholder-text-muted/60 focus:outline-hidden focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute inset-y-0 end-0 flex items-center pe-3 text-text-muted hover:text-text transition"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || isLoading}
            className="w-full py-3 rounded-xl bg-primary hover:bg-primary-light text-white font-bold text-sm shadow-md transition-all duration-150 flex items-center justify-center gap-2 focus:ring-2 focus:ring-secondary disabled:opacity-50"
          >
            {submitting ? (
              <span className="w-4 h-4 border-2 border-white/60 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>{language === 'ar' ? 'تسجيل الدخول' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              </>
            )}
          </button>
        </form>

        {/* Security Notice */}
        <div className="mt-6 pt-5 border-t border-border flex items-center gap-2 text-[11px] text-text-muted justify-center text-center">
          <ShieldCheck className="w-4 h-4 text-secondary shrink-0" />
          <span>
            {language === 'ar'
              ? 'محمي بواسطة Supabase Auth • يسمح بالدخول لأدوار Employee و Admin فقط'
              : 'Secured via Supabase Auth • Access restricted to Employee and Admin profiles'}
          </span>
        </div>
      </div>
    </div>
  );
};
