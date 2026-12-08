import React from 'react';
import { Menu, Globe, Bell, User, LogOut, Lock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { NavItemKey } from './Sidebar';
import { StatusBadge } from '../shared/StatusBadge';

export interface TopNavbarProps {
  currentTab: NavItemKey;
  onOpenMobileSidebar: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  currentTab,
  onOpenMobileSidebar,
}) => {
  const { language, toggleLanguage, t } = useLanguage();
  const { user, profile, isAdmin, signOut, openLoginModal } = useAuth();

  const getPageTitle = (key: NavItemKey): string => {
    switch (key) {
      case 'dashboard':
        return t('nav.dashboard');
      case 'analytics':
        return t('nav.analytics');
      case 'ai_insights':
        return t('nav.ai_insights');
      case 'employees':
        return t('nav.employees');
      case 'departments':
        return t('nav.departments');
      case 'settings':
        return t('nav.settings');
      case 'daily_reports':
        return t('nav.daily_reports');
      default:
        return '';
    }
  };

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'User';

  return (
    <header className="h-16 bg-surface border-b border-border sticky top-0 z-30 px-4 md:px-8 flex items-center justify-between">
      {/* Left: Mobile Toggle & Page Title */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="p-2 rounded-lg text-text-muted hover:text-text-main hover:bg-background md:hidden transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h2 className="text-lg font-bold text-text-main tracking-tight">
            {getPageTitle(currentTab)}
          </h2>
          <p className="text-xs text-text-muted hidden sm:block">
            {t('app.module')}
          </p>
        </div>
      </div>

      {/* Right: Language Switcher, Preview/Auth Indicator, Notifications, User / Login */}
      <div className="flex items-center gap-2 md:gap-3">
        {/* Language Toggle */}
        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-text-main hover:bg-background transition-colors"
          title="Toggle Language / تبديل اللغة"
        >
          <Globe className="w-4 h-4 text-secondary" />
          <span>{language === 'en' ? 'العربية' : 'English'}</span>
        </button>

        {/* Notifications Icon (links to Daily Reports / notifications in M5) */}
        <button
          type="button"
          className="p-2 rounded-lg text-text-muted hover:text-text-main hover:bg-background relative transition-colors"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 rtl:right-auto rtl:left-1.5 w-2 h-2 rounded-full bg-secondary" />
        </button>

        {/* User / Auth State Controls */}
        <div className="flex items-center gap-2.5 ps-2 border-s border-border">
          {user ? (
            /* Authenticated User View */
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                <User className="w-4 h-4" />
              </div>
              <div className="hidden sm:block text-start">
                <p className="text-xs font-semibold text-text-main leading-tight truncate max-w-[120px]">
                  {displayName}
                </p>
                <div className="flex items-center gap-1 mt-0.5">
                  <StatusBadge status={isAdmin ? 'active' : 'inactive'} className="text-[10px] py-0 px-1.5" />
                  <span className="text-[10px] text-text-muted font-mono uppercase">
                    {profile?.role || 'Guest'}
                  </span>
                </div>
              </div>

              {/* Sign Out Button */}
              <button
                type="button"
                onClick={signOut}
                className="p-1.5 rounded-lg text-text-muted hover:text-danger hover:bg-red-50 transition-colors ml-1 rtl:ml-0 rtl:mr-1"
                title={t('auth.sign_out')}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            /* Public Preview: Unauthenticated view with Admin Sign In CTA */
            <div className="flex items-center gap-2">
              <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                {language === 'ar' ? 'معاينة عامة (للقراءة فقط)' : 'Public Preview (Read-only)'}
              </span>

              <button
                type="button"
                onClick={openLoginModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-primary hover:bg-primary-hover shadow-sm transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-secondary-light" />
                <span>{language === 'ar' ? 'دخول الإدارة' : 'Admin Sign In'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
