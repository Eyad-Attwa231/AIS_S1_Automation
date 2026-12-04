import React, { useState } from 'react';
import {
  Menu,
  Bell,
  Globe,
  User,
  Check,
  AlertTriangle,
  Volume2,
  VolumeX,
  CheckCheck,
} from 'lucide-react';
import type { NotificationItem, StaffMember } from '../../types/module3';
import {
  formatNotificationTimestamp,
  getLocalizedNotificationContent,
  isEscalationEngineNotification,
} from '../../utils/notificationUtils';
import {
  requestDesktopNotificationPermission,
  type AlertPreferences,
} from '../../utils/alertPreferences';

export interface TopNavbarProps {
  title: string;
  subtitle?: string;
  onOpenMobileSidebar: () => void;
  locale: 'en' | 'ar';
  onToggleLocale: () => void;
  notifications: NotificationItem[];
  currentUser: StaffMember;
  onNotificationClick?: (notification: NotificationItem) => void;
  onMarkAllRead?: () => void;
  onViewAllNotifications?: () => void;
  alertPrefs?: AlertPreferences;
  onUpdateAlertPrefs?: (next: AlertPreferences) => void;
  onSignOut?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  title,
  subtitle,
  onOpenMobileSidebar,
  locale,
  onToggleLocale,
  notifications,
  currentUser,
  onNotificationClick,
  onMarkAllRead,
  onViewAllNotifications,
  alertPrefs,
  onUpdateAlertPrefs,
  onSignOut,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAlertPrefs, setShowAlertPrefs] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);

  const isAr = locale === 'ar';
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const recentNotifications = notifications.slice(0, 10);

  const handleToggleDesktopAlerts = async () => {
    if (!alertPrefs || !onUpdateAlertPrefs) return;
    setPermissionNotice(null);

    if (!alertPrefs.desktopEnabled) {
      const perm = await requestDesktopNotificationPermission();
      if (perm === 'granted') {
        onUpdateAlertPrefs({ ...alertPrefs, desktopEnabled: true, muted: false });
      } else if (perm === 'unsupported') {
        setPermissionNotice(
          isAr
            ? 'هذا المتصفح لا يدعم إشعارات سطح المكتب.'
            : 'Desktop notifications are not supported in this browser.'
        );
      } else {
        setPermissionNotice(
          isAr
            ? 'تم رفض إذن إشعارات المتصفح. يرجى السماح بها من إعدادات المتصفح.'
            : 'Browser notification permission was denied. Enable it in browser site settings.'
        );
      }
    } else {
      onUpdateAlertPrefs({ ...alertPrefs, desktopEnabled: false });
    }
  };

  return (
    <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 md:px-8 flex items-center justify-between sticky top-0 z-20 shadow-xs">
      {/* Left: Mobile Toggle & Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 text-[#64748B] hover:text-[#16324F] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer shrink-0"
          aria-label={isAr ? 'فتح قائمة التنقل' : 'Open Navigation Menu'}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold text-[#16324F] leading-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-[#64748B] hidden sm:block mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Right: Actions, Language Switch, Optional Alert Prefs, Notifications, Staff User */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Language Switch Button */}
        <button
          type="button"
          onClick={onToggleLocale}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] text-[#16324F] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          title={isAr ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}
        >
          <Globe className="w-3.5 h-3.5 text-[#267C83]" />
          <span>{isAr ? 'English' : 'عربي'}</span>
        </button>

        {/* Opt-in Sound & Desktop Alert Preferences */}
        {alertPrefs && onUpdateAlertPrefs && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowAlertPrefs((prev) => !prev);
                setShowNotifications(false);
              }}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                (alertPrefs.desktopEnabled || alertPrefs.soundEnabled) && !alertPrefs.muted
                  ? 'text-[#267C83] bg-[#F0FDFA] hover:bg-[#CCFBF1]'
                  : 'text-[#64748B] hover:text-[#16324F] hover:bg-[#F1F5F9]'
              }`}
              aria-label={isAr ? 'إعدادات التنبيهات الصوتية وسطح المكتب' : 'Alert sound & desktop settings'}
              title={isAr ? 'إعدادات التنبيهات الاختيارية' : 'Optional Alert Preferences'}
            >
              {alertPrefs.muted || (!alertPrefs.desktopEnabled && !alertPrefs.soundEnabled) ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {showAlertPrefs && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowAlertPrefs(false)}
                />
                <div className="absolute end-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-[#E2E8F0] p-3.5 z-40 space-y-3 text-xs">
                  <div className="font-bold text-[#16324F] border-b border-[#F1F5F9] pb-2">
                    {isAr ? 'التنبيهات الاختيارية (Opt-in)' : 'Optional Live Alerts (Opt-in)'}
                  </div>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-[#263445] font-medium">
                      {isAr ? 'إشعارات متصفح سطح المكتب' : 'Desktop Browser Alerts'}
                    </span>
                    <input
                      type="checkbox"
                      checked={alertPrefs.desktopEnabled}
                      onChange={() => void handleToggleDesktopAlerts()}
                      className="rounded border-[#CBD5E1] text-[#267C83] focus:ring-[#267C83]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-[#263445] font-medium">
                      {isAr ? 'نغمة تنبيه هادئة للمهام العاجلة' : 'Subtle Audio Chime'}
                    </span>
                    <input
                      type="checkbox"
                      checked={alertPrefs.soundEnabled}
                      onChange={(e) =>
                        onUpdateAlertPrefs({
                          ...alertPrefs,
                          soundEnabled: e.target.checked,
                          muted: e.target.checked ? false : alertPrefs.muted,
                        })
                      }
                      className="rounded border-[#CBD5E1] text-[#267C83] focus:ring-[#267C83]"
                    />
                  </label>

                  {(alertPrefs.desktopEnabled || alertPrefs.soundEnabled) && (
                    <label className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] cursor-pointer">
                      <span className="text-[#64748B]">
                        {isAr ? 'كتم مؤقت للتنبيهات' : 'Mute Alerts Temporarily'}
                      </span>
                      <input
                        type="checkbox"
                        checked={alertPrefs.muted}
                        onChange={(e) =>
                          onUpdateAlertPrefs({ ...alertPrefs, muted: e.target.checked })
                        }
                        className="rounded border-[#CBD5E1] text-[#DC2626] focus:ring-[#DC2626]"
                      />
                    </label>
                  )}

                  {permissionNotice && (
                    <p className="text-[11px] text-[#B45309] bg-[#FEF3C7] p-2 rounded-lg">
                      {permissionNotice}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Notifications Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((prev) => !prev);
              setShowAlertPrefs(false);
            }}
            className="p-2 text-[#64748B] hover:text-[#16324F] hover:bg-[#F1F5F9] rounded-lg transition-colors relative cursor-pointer"
            aria-label={isAr ? 'عرض الإشعارات' : 'View notifications'}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span
                data-testid="navbar-unread-badge"
                className="absolute -top-0.5 -end-0.5 min-w-4 h-4 px-1 bg-[#DC2626] text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Modal Dropdown */}
          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowNotifications(false)}
              />
              <div className="absolute end-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-xl border border-[#E2E8F0] py-2 z-40 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-4 py-2 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F]">
                    {isAr ? 'الإشعارات والتنبيهات' : 'Notifications & Alerts'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] px-2 py-0.5 bg-[#EFF6FF] text-[#2563EB] font-semibold rounded-full">
                      {unreadCount} {isAr ? 'غير مقروء' : 'unread'}
                    </span>
                    {unreadCount > 0 && onMarkAllRead && (
                      <button
                        type="button"
                        onClick={() => onMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#267C83] hover:text-[#16324F] cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>{isAr ? 'قراءة الكل' : 'Mark all'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-[#F1F5F9]">
                  {recentNotifications.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#64748B]">
                      {isAr ? 'لا توجد إشعارات حالياً' : 'No notifications yet'}
                    </div>
                  ) : (
                    recentNotifications.map((notif) => {
                      const localized = getLocalizedNotificationContent(notif, isAr);
                      const isEscalation =
                        notif.type === 'escalation' || isEscalationEngineNotification(notif);

                      return (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            if (onNotificationClick) {
                              onNotificationClick(notif);
                            }
                            setShowNotifications(false);
                          }}
                          className={`w-full text-start p-3.5 hover:bg-[#F8FAFC] transition-colors cursor-pointer flex items-start gap-3 ${
                            !notif.isRead ? 'bg-[#F4F7FA]/80' : ''
                          }`}
                        >
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              isEscalation
                                ? 'bg-[#FEE2E2] text-[#DC2626]'
                                : 'bg-[#EFF6FF] text-[#2563EB]'
                            }`}
                          >
                            {isEscalation ? (
                              <AlertTriangle className="w-4 h-4" />
                            ) : (
                              <Check className="w-4 h-4" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-[#16324F] leading-snug">
                                {localized.title}
                              </p>
                              {!notif.isRead && (
                                <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2 leading-relaxed">
                              {localized.message}
                            </p>
                            <span className="text-[10px] text-[#94A3B8] block mt-1">
                              {formatNotificationTimestamp(notif.createdAt, isAr)}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {onViewAllNotifications && (
                  <div className="p-2 border-t border-[#E2E8F0] bg-[#F8FAFC] text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        onViewAllNotifications();
                      }}
                      className="text-xs font-semibold text-[#267C83] hover:text-[#16324F] transition-colors cursor-pointer"
                    >
                      {isAr
                        ? 'عرض كافة الإشعارات وصفحة التصعيد'
                        : 'View All Notifications & Escalation'}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Staff User Card */}
        <div className="flex items-center gap-2.5 ps-2 border-s border-[#E2E8F0]">
          <div className="w-8 h-8 rounded-full bg-[#16324F] text-white flex items-center justify-center text-xs font-bold shrink-0">
            <User className="w-4 h-4" />
          </div>
          <div className="hidden md:block text-start">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[#16324F] leading-none">
                {isAr ? currentUser.nameAr || currentUser.name : currentUser.name}
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  currentUser.isActive !== false ? 'bg-[#16A34A]' : 'bg-[#94A3B8]'
                }`}
                title={
                  currentUser.isActive !== false
                    ? isAr
                      ? 'في الخدمة'
                      : 'On Duty'
                    : isAr
                    ? 'خارج الخدمة'
                    : 'Off Duty'
                }
              />
            </div>
            <span className="text-[10px] text-[#64748B] block mt-0.5">
              {currentUser.role}
            </span>
          </div>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="text-xs px-2 py-1 rounded border border-[#E2E8F0] text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEE2E2]/30 transition-colors cursor-pointer"
              title={isAr ? 'تسجيل الخروج' : 'Sign out'}
            >
              {isAr ? 'خروج' : 'Logout'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopNavbar;
