import React from 'react';
import {
  LayoutDashboard,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  ConciergeBell,
  Clock,
  Building2,
  X,
  BedDouble,
  LogOut,
  User,
  ShieldCheck,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';

export type ActivePage =
  | 'rooms-dashboard'
  | 'room-status'
  | 'housekeeping'
  | 'maintenance'
  | 'front-desk'
  | 'shifts';

interface SidebarProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  isOpen,
  onClose,
}) => {
  const { t, language } = useLanguage();
  const { realRooms, realShifts } = useApp();
  const { user, logout } = useAuth();

  // All counters strictly computed from real Supabase rooms data
  const totalRealRooms = realRooms.length;
  const housekeepingCount = realRooms.filter(
    (r) => r.status === 'dirty' || r.status === 'cleaning' || r.status === 'ready'
  ).length;
  const maintenanceCount = realRooms.filter((r) => r.status === 'maintenance').length;
  const readyOrAvailableCount = realRooms.filter(
    (r) => r.status === 'ready' || r.status === 'available'
  ).length;

  const navItems = [
    {
      id: 'rooms-dashboard' as ActivePage,
      label: t('navRoomsDashboard'),
      icon: LayoutDashboard,
      badge: `${totalRealRooms}`,
      badgeColor: 'bg-slate-200 text-primary',
    },
    {
      id: 'room-status' as ActivePage,
      label: t('navRoomStatus'),
      icon: SlidersHorizontal,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'housekeeping' as ActivePage,
      label: t('navHousekeeping'),
      icon: Sparkles,
      badge: housekeepingCount > 0 ? `${housekeepingCount}` : null,
      badgeColor: 'bg-amber-100 text-amber-900',
    },
    {
      id: 'maintenance' as ActivePage,
      label: t('navMaintenance'),
      icon: Wrench,
      badge: maintenanceCount > 0 ? `${maintenanceCount}` : null,
      badgeColor: 'bg-rose-100 text-rose-800',
    },
    {
      id: 'front-desk' as ActivePage,
      label: t('navFrontDesk'),
      icon: ConciergeBell,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'shifts' as ActivePage,
      label: t('navShifts'),
      icon: Clock,
      badge: realShifts.length > 0 ? `${realShifts.length}` : null,
      badgeColor: 'bg-emerald-100 text-emerald-800',
    },
  ];

  return (
    <>
      {/* Mobile Drawer Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-primary/60 backdrop-blur-xs z-40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-50 w-72 bg-[#16324F] text-white flex flex-col shadow-xl transition-transform duration-300 ease-in-out',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0 rtl:translate-x-full rtl:lg:translate-x-0'
        )}
      >
        {/* Brand / Logo Header */}
        <div className="h-16 flex items-center justify-between px-6 border-b border-white/10 bg-[#0f2236]/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#267C83] to-teal-400 flex items-center justify-center text-white shadow-md">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <h1 className="font-extrabold text-sm tracking-wide text-white">
                {t('appTitle')}
              </h1>
              <p className="text-[11px] text-teal-300 font-medium">
                {t('moduleSubtitle')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-1.5 custom-scrollbar">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-2">
            {language === 'ar' ? 'الوحدات التشغيلية' : 'OPERATIONS MODULES'}
          </p>

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  onClose();
                }}
                className={cn(
                  'w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-150',
                  isActive
                    ? 'bg-[#267C83] text-white shadow-md shadow-[#267C83]/30 translate-x-1 rtl:-translate-x-1'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                )}
              >
                <div className="flex items-center gap-3 truncate">
                  <Icon
                    className={cn(
                      'w-5 h-5 shrink-0',
                      isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </div>

                {item.badge && (
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0',
                      item.badgeColor
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Quick Room Readiness Summary - strictly computed from real rooms data */}
        <div className="p-4 mx-4 mb-2 rounded-xl bg-white/5 border border-white/10">
          <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
            <span className="flex items-center gap-1.5">
              <BedDouble className="w-4 h-4 text-teal-300" />
              <span>{language === 'ar' ? 'جاهزية الغرف' : 'Room Readiness'}</span>
            </span>
            <span dir="ltr" className="font-bold text-white">
              {readyOrAvailableCount} / {totalRealRooms}
            </span>
          </div>
          <div className="w-full bg-slate-700/60 rounded-full h-2 overflow-hidden flex">
            <div
              className="bg-emerald-400 h-full transition-all duration-500"
              style={{
                width: `${(readyOrAvailableCount / (totalRealRooms || 1)) * 100}%`,
              }}
              title="Available / Ready"
            />
            <div
              className="bg-blue-400 h-full transition-all duration-500"
              style={{
                width: `${(realRooms.filter((r) => r.status === 'cleaning').length / (totalRealRooms || 1)) * 100}%`,
              }}
              title="Cleaning"
            />
            <div
              className="bg-amber-400 h-full transition-all duration-500"
              style={{
                width: `${(realRooms.filter((r) => r.status === 'dirty').length / (totalRealRooms || 1)) * 100}%`,
              }}
              title="Dirty"
            />
            <div
              className="bg-rose-400 h-full transition-all duration-500"
              style={{
                width: `${(realRooms.filter((r) => r.status === 'maintenance').length / (totalRealRooms || 1)) * 100}%`,
              }}
              title="Maintenance"
            />
          </div>
        </div>

        {/* User Profile Card from real profiles table */}
        {user && (
          <div className="mx-4 mb-3 p-3 rounded-xl bg-[#0f2236] border border-white/10 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 truncate">
              <div className="w-8 h-8 rounded-full bg-secondary/30 text-teal-300 flex items-center justify-center font-bold text-xs shrink-0">
                {user.role === 'admin' ? (
                  <ShieldCheck className="w-4 h-4 text-teal-300" />
                ) : (
                  <User className="w-4 h-4 text-teal-300" />
                )}
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-white truncate leading-tight">
                  {user.name}
                </p>
                <span className="text-[10px] text-teal-300 font-bold uppercase tracking-wider block">
                  {user.role}
                </span>
              </div>
            </div>

            <button
              onClick={() => logout()}
              title={language === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/5 rounded-lg transition shrink-0"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Version info */}
        <div className="p-3 border-t border-white/10 text-center text-[11px] text-slate-400">
          HMS Operations v4.2 • Protected Staff Portal
        </div>
      </aside>
    </>
  );
};
