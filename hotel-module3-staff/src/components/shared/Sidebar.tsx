import React from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  UserCheck,
  Building2,
  Bell,
  Sparkles,
  Hotel,
  X,
} from 'lucide-react';
import type { IntegrationHealthStatus } from '../../types/module3';

export type NavigationPage =
  | 'dashboard'
  | 'my-tasks'
  | 'assignment'
  | 'departments'
  | 'notifications'
  | 'ai-insights';

export interface SidebarBadges {
  openTasks?: number;
  unassignedTasks?: number;
  unreadNotifications?: number;
}

export interface SidebarProps {
  currentPage: NavigationPage;
  onNavigate: (page: NavigationPage) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isAdmin?: boolean;
  badges?: SidebarBadges;
  connectionStatus?: IntegrationHealthStatus;
  isAr?: boolean;
}

function formatBadgeValue(count?: number): string | undefined {
  if (typeof count !== 'number' || count <= 0) return undefined;
  return count > 99 ? '99+' : String(count);
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPage,
  onNavigate,
  isOpenMobile,
  onCloseMobile,
  isAdmin = false,
  badges,
  connectionStatus = 'configured',
  isAr = false,
}) => {
  const allNavItems: Array<{
    id: NavigationPage;
    labelEn: string;
    labelAr: string;
    icon: React.ReactNode;
    badge?: string;
    adminOnly?: boolean;
  }> = [
    {
      id: 'dashboard',
      labelEn: isAdmin ? 'Operations Dashboard' : 'Staff Dashboard',
      labelAr: isAdmin ? 'لوحة تحكم العمليات' : 'لوحة تحكم الموظف',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'my-tasks',
      labelEn: isAdmin ? 'All & Assigned Tasks' : 'My Assigned Tasks',
      labelAr: isAdmin ? 'جميع المهام والمسندة' : 'مهامي المسندة',
      icon: <CheckSquare className="w-5 h-5" />,
      badge: formatBadgeValue(badges?.openTasks),
    },
    {
      id: 'assignment',
      labelEn: 'Task Assignment',
      labelAr: 'إسناد وتوزيع المهام',
      icon: <UserCheck className="w-5 h-5" />,
      badge: formatBadgeValue(badges?.unassignedTasks),
      adminOnly: true,
    },
    {
      id: 'departments',
      labelEn: 'Departments & Staff',
      labelAr: 'الأقسام والموظفون',
      icon: <Building2 className="w-5 h-5" />,
    },
    {
      id: 'notifications',
      labelEn: 'Notifications & Escalation',
      labelAr: 'الإشعارات والتصعيد',
      icon: <Bell className="w-5 h-5" />,
      badge: formatBadgeValue(badges?.unreadNotifications),
    },
    {
      id: 'ai-insights',
      labelEn: 'AI Operations Insights',
      labelAr: 'تحليلات الذكاء الاصطناعي',
      icon: <Sparkles className="w-5 h-5" />,
      adminOnly: true,
    },
  ];

  const navItems = allNavItems.filter((item) => !item.adminOnly || isAdmin);

  const renderStatusIndicator = () => {
    if (connectionStatus === 'verified') {
      return {
        dotClass: 'bg-[#16A34A] animate-pulse',
        label: isAr ? 'متصل بقاعدة البيانات المباشرة' : 'Supabase Live Connected',
      };
    }
    if (connectionStatus === 'configured') {
      return {
        dotClass: 'bg-[#F59E0B]',
        label: isAr ? 'تم الضبط — جاري المزامنة' : 'Configured • Syncing',
      };
    }
    if (connectionStatus === 'unconfigured') {
      return {
        dotClass: 'bg-[#94A3B8]',
        label: isAr ? 'لم يتم ضبط بيانات الاتصال' : 'Database Not Configured',
      };
    }
    return {
      dotClass: 'bg-[#DC2626]',
      label: isAr ? 'خطأ في الاتصال بالخدمة' : 'Connection Degraded',
    };
  };

  const statusMeta = renderStatusIndicator();

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#16324F] text-white select-none">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#263445]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#267C83] flex items-center justify-center text-white shadow-xs">
            <Hotel className="w-5 h-5" />
          </div>
          <div>
            <span className="font-bold text-sm tracking-wide block leading-tight">
              GRAND LUXE HOTEL
            </span>
            <span className="text-[11px] text-[#94A3B8] block">
              {isAr ? 'موديول 3: المهام والموظفون' : 'Module 3: Staff & Tasks'}
            </span>
          </div>
        </div>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1 text-[#94A3B8] hover:text-white rounded cursor-pointer"
          aria-label={isAr ? 'إغلاق القائمة الجانبية' : 'Close Sidebar'}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Section */}
      <nav
        className="flex-1 py-4 px-3 space-y-1.5 overflow-y-auto"
        aria-label={isAr ? 'التنقل الرئيسي' : 'Primary Navigation'}
      >
        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
          {isAr ? 'القائمة الرئيسية' : 'Operations'}
        </div>

        {navItems.map((item) => {
          const isActive = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#267C83] text-white shadow-xs'
                  : 'text-[#CBD5E1] hover:text-white hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={isActive ? 'text-white' : 'text-[#94A3B8]'}>
                  {item.icon}
                </span>
                <span>{isAr ? item.labelAr : item.labelEn}</span>
              </div>

              {item.badge && (
                <span
                  data-testid={`sidebar-badge-${item.id}`}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-white text-[#16324F]'
                      : item.id === 'notifications'
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#263445] text-[#E2E8F0]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* System Status / Owner Footer */}
      <div className="p-4 border-t border-[#263445] bg-[#0E2033]/60 text-xs text-[#94A3B8]">
        <div className="flex items-center gap-2 mb-1.5">
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dotClass}`} />
          <span className="text-[11px] font-medium text-white truncate">
            {statusMeta.label}
          </span>
        </div>
        <p className="text-[11px] text-[#94A3B8]">
          {isAr
            ? 'المسؤول: زياد وليد (Module 3)'
            : 'Module Owner: Ziad Walid'}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 fixed inset-y-0 start-0 z-30 shadow-md">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden backdrop-blur-xs"
          onClick={onCloseMobile}
        />
      )}

      {/* Mobile Drawer */}
      <div
        className={`fixed inset-y-0 start-0 z-50 w-72 lg:hidden transition-transform duration-300 ease-in-out ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
};

export default Sidebar;
