import React, { useState } from 'react';
import { useAuth } from './context/AuthContext';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { NavItemKey } from './components/layout/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { InsightsPage } from './pages/InsightsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { SettingsPage } from './pages/SettingsPage';
import { DailyReportsPage } from './pages/DailyReportsPage';
import { LoginModal } from './components/auth/LoginModal';
import { LoadingState } from './components/shared/LoadingState';
import { useLanguage } from './context/LanguageContext';
import { supabaseConfigurationError } from './lib/supabase';

export const App: React.FC = () => {
  const { isLoading } = useAuth();
  const { language } = useLanguage();
  const [currentTab, setCurrentTab] = useState<NavItemKey>('dashboard');

  // Loading state while initializing Supabase auth session
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8">
        <LoadingState message="Connecting to Hotel Management System..." />
      </div>
    );
  }

  if (supabaseConfigurationError) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div role="alert" className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950 shadow-sm">
          <h1 className="text-lg font-bold">{language === 'ar' ? 'إعداد Supabase مطلوب' : 'Supabase configuration required'}</h1>
          <p className="mt-2 text-sm" dir="ltr">{supabaseConfigurationError}</p>
          <p className="mt-3 text-xs">{language === 'ar' ? 'تحقق من ملف البيئة المحلي للنشر أو التطوير. لا تضع مفاتيح سرية في الواجهة.' : 'Check the local or deployment environment configuration. Do not put secret keys in the frontend.'}</p>
        </div>
      </div>
    );
  }

  // Public Preview & Admin Mode: Everyone can navigate all 7 pages!
  // Write actions are guarded based on profiles.role === 'admin'
  const renderContent = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'ai_insights':
        return <InsightsPage />;
      case 'employees':
        return <EmployeesPage />;
      case 'departments':
        return <DepartmentsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'daily_reports':
        return <DailyReportsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <DashboardLayout currentTab={currentTab} onSelectTab={setCurrentTab}>
        {renderContent()}
      </DashboardLayout>

      {/* Admin Login Modal (Triggered via Top Bar or Admin-only actions) */}
      <LoginModal />
    </>
  );
};

export default App;
