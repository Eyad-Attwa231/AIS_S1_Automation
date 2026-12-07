import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { RouteGuard } from './components/auth/RouteGuard';
import { Layout } from './components/layout/Layout';
import { ActivePage } from './components/layout/Sidebar';
import { RoomsDashboard } from './pages/RoomsDashboard';
import { RoomStatusMgmt } from './pages/RoomStatusMgmt';
import { Housekeeping } from './pages/Housekeeping';
import { Maintenance } from './pages/Maintenance';
import { FrontDesk } from './pages/FrontDesk';
import { Shifts } from './pages/Shifts';

const MainAppContent: React.FC = () => {
  const { t, language } = useLanguage();
  const [activePage, setActivePage] = useState<ActivePage>('rooms-dashboard');
  const [selectedRoomForStatusChange, setSelectedRoomForStatusChange] = useState<string | null>(null);

  const handleNavigateToStatusChange = (roomNumber: string) => {
    setSelectedRoomForStatusChange(roomNumber);
    setActivePage('room-status');
  };

  const getPageMeta = () => {
    switch (activePage) {
      case 'rooms-dashboard':
        return {
          title: language === 'ar' ? 'لوحة معلومات الغرف' : 'Rooms Dashboard',
          description:
            language === 'ar'
              ? 'متابعة شاملة ومباشرة لجميع غرف الفندق، الحالات، الطوابق، ونسب الإشغال.'
              : 'Real-time overview of all 20 guest rooms, occupancy analytics, floor distributions, and live status filters.',
        };
      case 'room-status':
        return {
          title: language === 'ar' ? 'إدارة حالات الغرف' : 'Room Status Management',
          description:
            language === 'ar'
              ? 'تغيير وتحديث حالة أي غرفة عبر القائمة المنسدلة مع التحقق والتأكيد الإلزامي.'
              : 'Modify room operational states via dropdown selection with strict confirmation dialogues.',
        };
      case 'housekeeping':
        return {
          title: language === 'ar' ? 'خدمة الغرف والتدبير المنزلي' : 'Housekeeping Operations',
          description:
            language === 'ar'
              ? 'إدارة الغرف بحسب مراحل التنظيف (dirty / cleaning / ready) وبدء دورات النظافة والاعتماد.'
              : 'Manage room turnover workflow for dirty, cleaning, and inspected ready rooms.',
        };
      case 'maintenance':
        return {
          title: language === 'ar' ? 'الصيانة وإدارة الأعطال' : 'Maintenance & Work Orders',
          description:
            language === 'ar'
              ? 'حصر الغرف المعطلة تحت الصيانة، وتسجيل بلاغات الصيانة الجديدة ومتابعة الإصلاح.'
              : 'Track out-of-order rooms under maintenance, create repair work orders, and mark resolutions.',
        };
      case 'front-desk':
        return {
          title: language === 'ar' ? 'مكتب الاستقبال والحجوزات' : 'Front Desk & Guest Reception',
          description:
            language === 'ar'
              ? 'استعراض حجوزات النزلاء ومطابقتها مع جاهزية الغرف (إجراءات الدخول والمغادرة قيد الربط والتكامل).'
              : 'Guest arrival roster and room allocations with pending PMS core integration check-in actions.',
        };
      case 'shifts':
        return {
          title: language === 'ar' ? 'الورديات وتسليم المناوبة' : 'Shift Management & Handover',
          description:
            language === 'ar'
              ? 'جدول نوبات العمل، طاقم الموظفين، ونموذج مسودة تقرير تسليم الوردية (غير محفوظ في قاعدة البيانات).'
              : 'Operational shift schedules, on-duty team rosters, and real-time handover notes draft form.',
        };
      default:
        return {
          title: t('appTitle'),
          description: t('moduleSubtitle'),
        };
    }
  };

  const { title, description } = getPageMeta();

  return (
    <Layout
      activePage={activePage}
      onNavigate={(page) => {
        if (page !== 'room-status') {
          setSelectedRoomForStatusChange(null);
        }
        setActivePage(page);
      }}
      pageTitle={title}
      pageDescription={description}
    >
      {activePage === 'rooms-dashboard' && (
        <RoomsDashboard onNavigateToStatusChange={handleNavigateToStatusChange} />
      )}
      {activePage === 'room-status' && (
        <RoomStatusMgmt initialRoomNumber={selectedRoomForStatusChange} />
      )}
      {activePage === 'housekeeping' && <Housekeeping />}
      {activePage === 'maintenance' && <Maintenance />}
      {activePage === 'front-desk' && <FrontDesk />}
      {activePage === 'shifts' && <Shifts />}
    </Layout>
  );
};

export const App: React.FC = () => {
  return (
    <LanguageProvider>
      <AuthProvider>
        <RouteGuard>
          <AppProvider>
            <MainAppContent />
          </AppProvider>
        </RouteGuard>
      </AuthProvider>
    </LanguageProvider>
  );
};

export default App;
