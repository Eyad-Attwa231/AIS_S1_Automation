import React, { useState, useEffect, useMemo } from 'react';
import {
  Menu,
  Languages,
  Clock,
  RotateCcw,
  Database,
  LogOut,
  User,
  ShieldCheck,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { ActivePage } from './Sidebar';
import { formatCairoTime } from '../../lib/utils';

interface NavbarProps {
  activePage?: ActivePage;
  onToggleSidebar: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ activePage, onToggleSidebar }) => {
  const { language, toggleLanguage } = useLanguage();
  const {
    isRoomsLive,
    isFrontDeskLive,
    isShiftsLive,
    realShifts,
    refreshAllData,
  } = useApp();
  const { user, logout } = useAuth();
  const [cairoTime, setCairoTime] = useState<string>('');

  // The navbar badge says "Supabase Live" ONLY on pages whose data really came from Supabase
  const isRealSupabasePage = useMemo(() => {
    switch (activePage) {
      case 'rooms-dashboard':
      case 'room-status':
      case 'housekeeping':
      case 'maintenance':
        return Boolean(isRoomsLive);
      case 'front-desk':
        return Boolean(isFrontDeskLive);
      case 'shifts':
        return Boolean(isShiftsLive);
      default:
        return false;
    }
  }, [activePage, isRoomsLive, isFrontDeskLive, isShiftsLive]);

  // Real-time clock in Africa/Cairo timezone
  useEffect(() => {
    const update = () => {
      const now = new Date();
      setCairoTime(
        new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
          timeZone: 'Africa/Cairo',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).format(now)
      );
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [language]);

  const primaryShift = realShifts[0];

  return (
    <header className="sticky top-0 z-30 h-16 bg-surface border-b border-border shadow-xs px-4 md:px-8 flex items-center justify-between transition-colors">
      {/* Left: Mobile hamburger & Shift / Cairo indicator */}
      <div className="flex items-center gap-3 md:gap-4">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-2 rounded-lg text-text hover:bg-slate-100 transition focus:ring-2 focus:ring-secondary/30"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Current Active Shift pill in Africa/Cairo Time */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-border text-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <span className="font-semibold text-primary">
            {language === 'ar' ? 'توقيت القاهرة' : 'Cairo Shift Duty'}
          </span>
          {primaryShift ? (
            <span dir="ltr" className="inline-flex items-center gap-1 text-text-muted font-mono text-[11px] select-none">
              <span>({formatCairoTime(primaryShift.start_time, language)}</span>
              <span className="text-slate-400">–</span>
              <span>{formatCairoTime(primaryShift.end_time, language)})</span>
            </span>
          ) : (
            <span dir="ltr" className="inline-block text-text-muted font-mono text-[11px]">
              (Africa/Cairo GMT+2)
            </span>
          )}
        </div>
      </div>

      {/* Right: Clock, Refresh, Supabase Live Badge, Language, User Profile & Logout */}
      <div className="flex items-center gap-2 md:gap-3">
        {/* Real-time Clock in Africa/Cairo */}
        <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background text-xs font-mono font-medium text-text-muted border border-border">
          <Clock className="w-3.5 h-3.5 text-secondary" />
          <span dir="ltr">{cairoTime || '00:00:00'}</span>
        </div>

        {/* Refresh All Real Data from Supabase */}
        <button
          onClick={() => refreshAllData()}
          title={language === 'ar' ? 'تحديث البيانات من Supabase' : 'Refresh live data from Supabase'}
          className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-slate-100 border border-transparent hover:border-border transition text-xs flex items-center gap-1.5"
        >
          <RotateCcw className="w-4 h-4 text-text-muted" />
          <span className="hidden xl:inline text-xs">
            {language === 'ar' ? 'تحديث' : 'Refresh'}
          </span>
        </button>

        {/* Supabase status badge: strictly shows "Supabase Live" only when data came from Supabase */}
        {isRealSupabasePage ? (
          <div
            title="Real data verified from Supabase"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-emerald-50 text-emerald-800 border-emerald-300 shadow-2xs"
          >
            <Database className="w-3 h-3 text-emerald-600" />
            <span>Supabase Live</span>
          </div>
        ) : (
          <div
            title="Data is currently loading or disconnected"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-slate-100 text-slate-700 border-slate-200"
          >
            <Database className="w-3 h-3 text-slate-500" />
            <span>Connecting...</span>
          </div>
        )}

        {/* Language Toggle Button */}
        <button
          onClick={toggleLanguage}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-white hover:bg-primary-light transition shadow-xs text-xs md:text-sm font-semibold focus:ring-2 focus:ring-secondary/40"
          aria-label="Toggle language between Arabic and English"
        >
          <Languages className="w-4 h-4 text-teal-300" />
          <span>{language === 'en' ? 'العربية' : 'English'}</span>
        </button>

        {/* Real User Profile (full_name and role from profiles table) & Logout Button */}
        {user && (
          <div className="flex items-center gap-2 ps-2.5 border-s border-border">
            <div className="hidden lg:flex flex-col text-end leading-none">
              <span className="text-xs font-bold text-primary truncate max-w-[130px]">
                {user.name}
              </span>
              <span className="text-[10px] uppercase font-bold text-secondary mt-0.5">
                {user.role}
              </span>
            </div>

            <button
              onClick={() => logout()}
              title={language === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}
              className="p-2 rounded-lg text-text-muted hover:text-rose-600 hover:bg-rose-50 transition border border-transparent hover:border-rose-200"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
