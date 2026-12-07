import React, { createContext, useContext, useState, useEffect } from 'react';
import { Language } from '../types/hms';

interface Translations {
  [key: string]: {
    en: string;
    ar: string;
  };
}

export const translations: Translations = {
  // App Title & Nav
  appTitle: {
    en: 'HMS Module 4',
    ar: 'نظام إدارة الفنادق - الوحدة 4',
  },
  moduleSubtitle: {
    en: 'Room & Shift Operations',
    ar: 'عمليات الغرف والورديات',
  },
  // Menu items
  navRoomsDashboard: {
    en: 'Rooms Dashboard',
    ar: 'لوحة معلومات الغرف',
  },
  navRoomStatus: {
    en: 'Room Status Management',
    ar: 'إدارة حالات الغرف',
  },
  navHousekeeping: {
    en: 'Housekeeping',
    ar: 'خدمة الغرف والتنظيف',
  },
  navMaintenance: {
    en: 'Maintenance',
    ar: 'الصيانة والبلاغات',
  },
  navFrontDesk: {
    en: 'Front Desk',
    ar: 'مكتب الاستقبال',
  },
  navShifts: {
    en: 'Shifts & Handover',
    ar: 'الورديات والتسليم',
  },
  // Statuses (must remain lowercase in data)
  available: {
    en: 'available',
    ar: 'متاح',
  },
  occupied: {
    en: 'occupied',
    ar: 'مشغول',
  },
  dirty: {
    en: 'dirty',
    ar: 'متسخ',
  },
  cleaning: {
    en: 'cleaning',
    ar: 'قيد التنظيف',
  },
  ready: {
    en: 'ready',
    ar: 'جاهز',
  },
  maintenance: {
    en: 'maintenance',
    ar: 'تحت الصيانة',
  },
  checked_in: {
    en: 'checked_in',
    ar: 'تم الدخول',
  },
  checked_out: {
    en: 'checked_out',
    ar: 'تمت المغادرة',
  },
  unknown: {
    en: 'unknown',
    ar: 'غير محدد',
  },
  // Stats
  totalRooms: {
    en: 'Total Rooms',
    ar: 'إجمالي الغرف',
  },
  occupancyRate: {
    en: 'Occupancy Rate',
    ar: 'نسبة الإشغال',
  },
  roomsReady: {
    en: 'Ready for Guests',
    ar: 'جاهزة للضيوف',
  },
  roomsNeedsCleaning: {
    en: 'Needs Housekeeping',
    ar: 'بحاجة لتنظيف',
  },
  roomsUnderMaintenance: {
    en: 'Under Maintenance',
    ar: 'قيد أعمال الصيانة',
  },
  // Table headers
  roomNumber: {
    en: 'Room Number',
    ar: 'رقم الغرفة',
  },
  roomType: {
    en: 'Type',
    ar: 'نوع الغرفة',
  },
  status: {
    en: 'Status',
    ar: 'الحالة',
  },
  floor: {
    en: 'Floor',
    ar: 'الطابق',
  },
  rate: {
    en: 'Nightly Rate',
    ar: 'سعر الليلة',
  },
  lastUpdated: {
    en: 'Last Updated',
    ar: 'آخر تحديث',
  },
  actions: {
    en: 'Actions',
    ar: 'الإجراءات',
  },
  notes: {
    en: 'Notes',
    ar: 'ملاحظات',
  },
  // Common UI
  searchPlaceholder: {
    en: 'Search by room number or type...',
    ar: 'ابحث برقم الغرفة أو النوع...',
  },
  filterByStatus: {
    en: 'All Statuses',
    ar: 'جميع الحالات',
  },
  filterByFloor: {
    en: 'All Floors',
    ar: 'جميع الطوابق',
  },
  filterByType: {
    en: 'All Room Types',
    ar: 'جميع أنواع الغرف',
  },
  clearFilters: {
    en: 'Clear Filters',
    ar: 'إعادة ضبط التصفية',
  },
  showingResults: {
    en: 'Showing',
    ar: 'عرض',
  },
  of: {
    en: 'of',
    ar: 'من أصل',
  },
  rooms: {
    en: 'rooms',
    ar: 'غرفة',
  },
  prevPage: {
    en: 'Previous',
    ar: 'السابق',
  },
  nextPage: {
    en: 'Next',
    ar: 'التالي',
  },
  save: {
    en: 'Save',
    ar: 'حفظ',
  },
  cancel: {
    en: 'Cancel',
    ar: 'إلغاء',
  },
  confirm: {
    en: 'Confirm',
    ar: 'تأكيد',
  },
  edit: {
    en: 'Change Status',
    ar: 'تغيير الحالة',
  },
  // Housekeeping
  startCleaning: {
    en: 'Start Cleaning',
    ar: 'بدء التنظيف',
  },
  markReady: {
    en: 'Mark Ready',
    ar: 'اعتماد كجاهز',
  },
  markDirty: {
    en: 'Mark Dirty',
    ar: 'تحديد كمتسخ',
  },
  assignedHousekeeper: {
    en: 'Assigned Attendant',
    ar: 'المسؤول عن التنظيف',
  },
  unassigned: {
    en: 'Unassigned',
    ar: 'غير مسند',
  },
  // Maintenance
  logIssue: {
    en: 'Log Maintenance Issue',
    ar: 'تسجيل بلاغ صيانة',
  },
  issueCategory: {
    en: 'Issue Category',
    ar: 'تصنيف العطل',
  },
  priority: {
    en: 'Priority',
    ar: 'الأولوية',
  },
  description: {
    en: 'Description / Details',
    ar: 'تفاصيل المشكلة',
  },
  reportedBy: {
    en: 'Reported By',
    ar: 'مُبلّغ الصيانة',
  },
  markResolved: {
    en: 'Resolve Issue',
    ar: 'حل المشكلة وإعادتها',
  },
  activeIssues: {
    en: 'Active Maintenance Work Orders',
    ar: 'بلاغات الصيانة النشطة',
  },
  resolvedIssues: {
    en: 'Resolved Issues History',
    ar: 'سجل البلاغات المنجزة',
  },
  // Front Desk
  guestName: {
    en: 'Guest Name',
    ar: 'اسم الضيف',
  },
  bookingRef: {
    en: 'Booking Ref',
    ar: 'مرجع الحجز',
  },
  checkIn: {
    en: 'Check-In',
    ar: 'تسجيل الدخول (Check-In)',
  },
  checkOut: {
    en: 'Check-Out',
    ar: 'تسجيل المغادرة (Check-Out)',
  },
  pendingIntegration: {
    en: 'Pending integration',
    ar: 'قيد الربط والتكامل (Pending integration)',
  },
  // Shifts
  activeShift: {
    en: 'Current Active Shift',
    ar: 'الوردية النشطة حالياً',
  },
  allShifts: {
    en: 'Roster & Shift Schedules',
    ar: 'جدول الورديات والموظفين',
  },
  handoverTitle: {
    en: 'Shift Handover Notes (Draft)',
    ar: 'تقرير تسليم الوردية (مسودة)',
  },
  handoverDraftNotice: {
    en: 'Draft only — this form is for real-time shift exchange and is not saved to the database.',
    ar: 'مسودة عمل فقط — هذا النموذج مخصص لتبادل الملاحظات بين المناوبات ولا يتم حفظه في قاعدة البيانات.',
  },
  keyIncidents: {
    en: 'Key Incidents & Operational Highlights',
    ar: 'أبرز الأحداث والملاحظات التشغيلية',
  },
  vipNotes: {
    en: 'VIP Arrivals & Special Guest Requests',
    ar: 'كبار الشخصيات والطلبات الخاصة',
  },
  pendingHkNotes: {
    en: 'Pending Housekeeping Items for Next Shift',
    ar: 'مهام التدبير المنزلي المعلقة للوردية التالية',
  },
  pendingMaintNotes: {
    en: 'Pending Maintenance / Engineering Follow-ups',
    ar: 'متابعات الصيانة والهندسة المعلقة',
  },
  cashDiscrepancy: {
    en: 'Cash Drawer / Front Desk Folio Notes',
    ar: 'ملاحظات الصندوق والمقبوضات',
  },
  clearDraft: {
    en: 'Clear Draft',
    ar: 'مسح المسودة',
  },
  saveDraftLocal: {
    en: 'Keep Local Draft',
    ar: 'حفظ كمسودة محلية',
  },
  draftSavedNotification: {
    en: 'Draft notes updated in session storage (not saved to database)',
    ar: 'تم تحديث مسودة الملاحظات في ذاكرة الجلسة (لم يتم الحفظ في قاعدة البيانات)',
  },
};

interface LanguageContextType {
  language: Language;
  direction: 'ltr' | 'rtl';
  toggleLanguage: () => void;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('hms_language');
    return (saved === 'ar' || saved === 'en') ? saved : 'en';
  });

  const direction = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.dir = direction;
    document.documentElement.lang = language;
    document.body.className = `bg-background text-text antialiased min-h-screen ${
      language === 'ar' ? 'font-cairo' : 'font-inter'
    }`;
    localStorage.setItem('hms_language', language);
  }, [language, direction]);

  const toggleLanguage = () => {
    setLanguageState((prev) => (prev === 'en' ? 'ar' : 'en'));
  };

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
  };

  const t = (key: string): string => {
    if (!translations[key]) {
      return key;
    }
    return translations[key][language] || translations[key].en || key;
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        direction,
        toggleLanguage,
        setLanguage,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
