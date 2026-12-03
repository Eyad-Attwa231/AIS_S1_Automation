import React from 'react';
import {
  LayoutDashboard,
  BarChart3,
  Sparkles,
  Users,
  Building2,
  Settings,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export type NavItemKey =
  | 'dashboard'
  | 'analytics'
  | 'ai_insights'
  | 'employees'
  | 'departments'
  | 'settings'
  | 'daily_reports';

export interface SidebarProps {
  currentTab: NavItemKey;
  onSelectTab: (tab: NavItemKey) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
}) => {
  const { t } = useLanguage();

  const navItems: { key: NavItemKey; label: string; icon: React.ReactNode }[] = [
    {
      key: 'dashboard',
      label: t('nav.dashboard'),
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      key: 'analytics',
      label: t('nav.analytics'),
      icon: <BarChart3 className="w-5 h-5" />,
    },
    {
      key: 'ai_insights',
      label: t('nav.ai_insights'),
      icon: <Sparkles className="w-5 h-5" />,
    },
    {
      key: 'employees',
      label: t('nav.employees'),
      icon: <Users className="w-5 h-5" />,
    },
    {
      key: 'departments',
      label: t('nav.departments'),
      icon: <Building2 className="w-5 h-5" />,
    },
    {
      key: 'settings',
      label: t('nav.settings'),
      icon: <Settings className="w-5 h-5" />,
    },
    {
      key: 'daily_reports',
      label: t('nav.daily_reports'),
      icon: <FileText className="w-5 h-5" />,
    },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 bg-[#16324F]/50 md:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-50 w-64 bg-[#16324F] text-white flex flex-col transition-transform duration-300 ease-in-out md:translate-x-0',
          isOpenMobile ? 'translate-x-0' : '-translate-x-full md:translate-x-0 rtl:translate-x-full rtl:md:translate-x-0'
        )}
      >
        {/* Brand / Logo */}
        <div className="h-16 flex items-center px-6 border-b border-white/10 gap-3">
          <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center font-bold text-lg text-white shadow-sm">
            H
          </div>
          <div className="overflow-hidden">
            <h1 className="text-sm font-bold tracking-tight text-white truncate">
              {t('app.title')}
            </h1>
            <p className="text-[11px] text-white/60 truncate">
              {t('app.module')}
            </p>
          </div>
        </div>

        {/* Role Badge */}
        <div className="px-6 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-secondary-light">
            <ShieldCheck className="w-4 h-4 text-secondary-light" />
            <span>{t('nav.admin_badge')}</span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary/30 text-white font-mono">
            M5
          </span>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = currentTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectTab(item.key);
                  if (onCloseMobile) onCloseMobile();
                }}
                className={cn(
                  'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-start',
                  isActive
                    ? 'bg-secondary text-white shadow-sm'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                )}
              >
                <span className={cn(isActive ? 'text-white' : 'text-white/60')}>
                  {item.icon}
                </span>
                <span className="flex-1 truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Footer info */}
        <div className="p-4 border-t border-white/10 text-xs text-white/40">
          <p className="truncate">HMS Graduation Project</p>
          <p className="text-[10px] text-white/30">Shared Supabase • n8n</p>
        </div>
      </aside>
    </>
  );
};
