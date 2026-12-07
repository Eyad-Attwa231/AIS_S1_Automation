import React, { useState } from 'react';
import { Sidebar, ActivePage } from './Sidebar';
import { Navbar } from './Navbar';
import { useLanguage } from '../../context/LanguageContext';
import { useApp } from '../../context/AppContext';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface LayoutProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  pageTitle: React.ReactNode;
  pageDescription: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onNavigate,
  pageTitle,
  pageDescription,
  actions,
  children,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { direction } = useLanguage();
  const { toasts, dismissToast } = useApp();

  return (
    <div className="min-h-screen bg-background text-text flex" dir={direction}>
      {/* Fixed Sidebar */}
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main Wrapper: offset by sidebar width on desktop using margin-inline-start */}
      <div className="flex-1 flex flex-col min-w-0 lg:ms-72 transition-all duration-300">
        {/* Top Navbar */}
        <Navbar activePage={activePage} onToggleSidebar={() => setSidebarOpen((prev) => !prev)} />

        {/* Page Header (page title + description) */}
        <section className="bg-surface border-b border-border py-6 px-4 md:px-8">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-xl md:text-2xl font-extrabold text-primary tracking-tight">
                {pageTitle}
              </h2>
              <p className="text-xs md:text-sm text-text-muted mt-1 max-w-2xl">
                {pageDescription}
              </p>
            </div>
            {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
          </div>
        </section>

        {/* Main Content Area */}
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast Notifications Overlay */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 end-4 z-50 flex flex-col gap-2 max-w-md w-full px-4 pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={cn(
                'pointer-events-auto p-4 rounded-xl shadow-lg border flex items-center justify-between gap-3 animate-in slide-in-from-bottom-5 duration-200',
                toast.type === 'success'
                  ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
                  : toast.type === 'warning'
                  ? 'bg-amber-50 text-amber-950 border-amber-300'
                  : toast.type === 'error'
                  ? 'bg-rose-50 text-rose-950 border-rose-300'
                  : 'bg-blue-50 text-blue-950 border-blue-300'
              )}
            >
              <div className="flex items-center gap-3">
                {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                {toast.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />}
                {toast.type === 'error' && <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />}
                {toast.type === 'info' && <Info className="w-5 h-5 text-blue-600 shrink-0" />}
                <p className="text-xs md:text-sm font-semibold">{toast.message}</p>
              </div>
              <button
                onClick={() => dismissToast(toast.id)}
                className="p-1 rounded-md hover:bg-black/5 text-slate-500 hover:text-slate-800"
                aria-label="Dismiss toast"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
