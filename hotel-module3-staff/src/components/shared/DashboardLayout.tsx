import React, { useState } from 'react';
import { Sidebar } from './Sidebar';
import type { NavigationPage, SidebarBadges } from './Sidebar';
import { TopNavbar } from './TopNavbar';
import type {
  IntegrationHealthStatus,
  NotificationItem,
  StaffMember,
} from '../../types/module3';
import type { AlertPreferences } from '../../utils/alertPreferences';

export interface DashboardLayoutProps {
  currentPage: NavigationPage;
  onNavigate: (page: NavigationPage) => void;
  pageTitle: string;
  pageSubtitle?: string;
  locale: 'en' | 'ar';
  onToggleLocale: () => void;
  notifications: NotificationItem[];
  currentUser: StaffMember;
  isAdmin?: boolean;
  sidebarBadges?: SidebarBadges;
  connectionStatus?: IntegrationHealthStatus;
  onNotificationClick?: (notification: NotificationItem) => void;
  onMarkAllRead?: () => void;
  onViewAllNotifications?: () => void;
  alertPrefs?: AlertPreferences;
  onUpdateAlertPrefs?: (next: AlertPreferences) => void;
  onSignOut?: () => void;
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  currentPage,
  onNavigate,
  pageTitle,
  pageSubtitle,
  locale,
  onToggleLocale,
  notifications,
  currentUser,
  isAdmin = false,
  sidebarBadges,
  connectionStatus = 'configured',
  onNotificationClick,
  onMarkAllRead,
  onViewAllNotifications,
  alertPrefs,
  onUpdateAlertPrefs,
  onSignOut,
  children,
}) => {
  const [isOpenMobile, setIsOpenMobile] = useState(false);
  const isAr = locale === 'ar';

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#263445] flex">
      {/* Sidebar */}
      <Sidebar
        currentPage={currentPage}
        onNavigate={onNavigate}
        isOpenMobile={isOpenMobile}
        onCloseMobile={() => setIsOpenMobile(false)}
        isAdmin={isAdmin}
        badges={sidebarBadges}
        connectionStatus={connectionStatus}
        isAr={isAr}
      />

      {/* Main Content Area */}
      <div className="flex-1 lg:ms-64 min-w-0 flex flex-col min-h-screen">
        <TopNavbar
          title={pageTitle}
          subtitle={pageSubtitle}
          onOpenMobileSidebar={() => setIsOpenMobile(true)}
          locale={locale}
          onToggleLocale={onToggleLocale}
          notifications={notifications}
          currentUser={currentUser}
          onNotificationClick={onNotificationClick}
          onMarkAllRead={onMarkAllRead}
          onViewAllNotifications={onViewAllNotifications}
          alertPrefs={alertPrefs}
          onUpdateAlertPrefs={onUpdateAlertPrefs}
          onSignOut={onSignOut}
        />

        <main className="flex-1 p-4 md:p-8 overflow-y-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
