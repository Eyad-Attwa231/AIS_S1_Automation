import React, { useMemo } from 'react';
import {
  ConciergeBell,
  Calendar,
  UserCheck,
  UserX,
  BedDouble,
  Link2,
  CalendarRange,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { FrontDeskBooking } from '../types/hms';
import { StatusBadge } from '../components/common/StatusBadge';
import { StatCard } from '../components/common/StatCard';
import { DataTable, Column } from '../components/common/DataTable';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import { formatDate, getDefaultDateRange } from '../lib/utils';

export const FrontDesk: React.FC = () => {
  const {
    frontDeskBookings,
    isFrontDeskLoading,
    frontDeskError,
    fetchFrontDeskBookings,
    frontDeskDateRange,
    setFrontDeskDateRange,
    realRooms,
  } = useApp();
  const { t, language } = useLanguage();

  // Handle date input changes and trigger RPC re-run
  const handleDateChange = (type: 'from' | 'to', value: string) => {
    const updated = {
      ...frontDeskDateRange,
      [type]: value,
    };
    setFrontDeskDateRange(updated);
    if (updated.from && updated.to) {
      fetchFrontDeskBookings(updated.from, updated.to);
    }
  };

  const handleResetDates = () => {
    const defaults = getDefaultDateRange();
    setFrontDeskDateRange(defaults);
    fetchFrontDeskBookings(defaults.from, defaults.to);
  };

  // 4 Stat Cards computed from the RPC result & real rooms
  const stats = useMemo(() => {
    const total = frontDeskBookings.length;
    const checkedIn = frontDeskBookings.filter((b) => b.status === 'checked_in').length;
    const confirmed = frontDeskBookings.filter((b) => b.status === 'confirmed').length;
    const readyRooms = realRooms.filter((r) => r.status === 'ready' || r.status === 'available').length;
    return { total, checkedIn, confirmed, readyRooms };
  }, [frontDeskBookings, realRooms]);

  // Columns from the real get_front_desk_bookings RPC schema:
  // Exactly: booking_id, room_id, room_number, guest_name, check_in, check_out, status
  // No price or joins used.
  const columns: Column<FrontDeskBooking>[] = [
    {
      key: 'guest_name',
      header: t('guestName'),
      sortable: true,
      render: (bkg) => (
        <div>
          <span className="font-semibold text-text block">{bkg.guest_name || 'N/A'}</span>
          <span className="text-[11px] font-mono text-text-muted">
            ID: {bkg.booking_id?.slice(0, 8)}...
          </span>
        </div>
      ),
    },
    {
      key: 'room_number',
      header: t('roomNumber'),
      sortable: true,
      render: (bkg) => (
        <span className="font-bold text-primary">
          {bkg.room_number ? `${language === 'ar' ? 'غرفة' : 'Room'} ${bkg.room_number}` : 'Unassigned'}
        </span>
      ),
    },
    {
      key: 'check_in',
      header: language === 'ar' ? 'تاريخ الدخول' : 'Check-In',
      sortable: true,
      render: (bkg) => (
        <span className="text-xs font-medium text-text">
          {formatDate(bkg.check_in, language)}
        </span>
      ),
    },
    {
      key: 'check_out',
      header: language === 'ar' ? 'تاريخ المغادرة' : 'Check-Out',
      sortable: true,
      render: (bkg) => (
        <span className="text-xs font-medium text-text">
          {formatDate(bkg.check_out, language)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('status'),
      align: 'center',
      render: (bkg) => <StatusBadge status={bkg.status} size="sm" />,
    },
    {
      key: 'actions',
      header: t('actions'),
      align: 'end',
      render: () => (
        <div className="flex items-center justify-end gap-2">
          {/* Check-in button: disabled as specified */}
          <button
            type="button"
            disabled
            title={language === 'ar' ? 'معطل - قيد الربط والتكامل' : 'Disabled - Pending integration'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed select-none"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{t('checkIn')}</span>
          </button>

          {/* Check-out button: disabled as specified */}
          <button
            type="button"
            disabled
            title={language === 'ar' ? 'معطل - قيد الربط والتكامل' : 'Disabled - Pending integration'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed select-none"
          >
            <UserX className="w-3.5 h-3.5" />
            <span>{t('checkOut')}</span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 4 Front Desk Stats computed from RPC result & rooms */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard
          title={language === 'ar' ? 'نزلاء مسجلون حالياً' : 'In-House Guests'}
          value={stats.checkedIn}
          accentColor="occupied"
          icon={<UserCheck className="w-5 h-5 text-[#16324F]" />}
          subtitle="status = checked_in"
        />

        <StatCard
          title={language === 'ar' ? 'حجوزات مؤكدة' : 'Confirmed Bookings'}
          value={stats.confirmed}
          accentColor="available"
          icon={<Calendar className="w-5 h-5 text-emerald-600" />}
          subtitle="status = confirmed"
        />

        <StatCard
          title={language === 'ar' ? 'إجمالي الحجوزات بالفترة' : 'Bookings in Range'}
          value={stats.total}
          accentColor="secondary"
          icon={<ConciergeBell className="w-5 h-5 text-secondary" />}
          subtitle={`${frontDeskDateRange.from} → ${frontDeskDateRange.to}`}
        />

        <StatCard
          title={language === 'ar' ? 'غرف جاهزة للتسكين' : 'Ready / Available Rooms'}
          value={
            <span dir="ltr" className="inline-flex items-center gap-1">
              <span>{stats.readyRooms}</span>
              <span className="text-text-muted font-normal">/</span>
              <span>{realRooms.length}</span>
            </span>
          }
          accentColor="ready"
          icon={<BedDouble className="w-5 h-5 text-emerald-600" />}
          subtitle="Available or Ready"
        />
      </div>

      {/* Single "Pending integration" Banner above the table as requested */}
      <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-amber-100 text-amber-800 shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-amber-950">
                {language === 'ar' ? 'تكامل مكتب الاستقبال' : 'Front Desk Operations Integration'}
              </h4>
              <span className="px-2.5 py-0.5 text-[11px] font-bold uppercase rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                Pending integration
              </span>
            </div>
            <p className="text-xs text-amber-900 mt-0.5">
              {language === 'ar'
                ? 'أزرار تسجيل الدخول والمغادرة (Check-In / Check-Out) معطلة حالياً بانتظار إتمام الربط والتكامل التزاماً بوضع القراءة فقط.'
                : 'Check-in and Check-out action buttons are disabled pending integration under read-only mode.'}
            </p>
          </div>
        </div>
      </div>

      {/* Date Range Selector Bar: "From" and "To" date inputs */}
      <div className="p-4 bg-surface rounded-xl border border-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-secondary/10 text-secondary shrink-0">
            <CalendarRange className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-primary uppercase tracking-wider">
              {language === 'ar' ? 'تحديد الفترة الزمنية للحجوزات' : 'Booking Filter Date Range'}
            </h4>
            <p className="text-[11px] text-text-muted">
              {language === 'ar'
                ? 'استدعاء دالة قاعدة البيانات get_front_desk_bookings ضمن الفترة المحددة'
                : 'Invokes get_front_desk_bookings RPC within the selected dates'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* From Date Input */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-text-muted">
              {language === 'ar' ? 'من:' : 'From:'}
            </label>
            <input
              type="date"
              value={frontDeskDateRange.from}
              onChange={(e) => handleDateChange('from', e.target.value)}
              className="py-1.5 px-3 text-xs font-semibold rounded-lg border border-border bg-background text-primary focus:outline-hidden focus:ring-2 focus:ring-secondary/30 transition cursor-pointer"
            />
          </div>

          {/* To Date Input */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-text-muted">
              {language === 'ar' ? 'إلى:' : 'To:'}
            </label>
            <input
              type="date"
              value={frontDeskDateRange.to}
              onChange={(e) => handleDateChange('to', e.target.value)}
              className="py-1.5 px-3 text-xs font-semibold rounded-lg border border-border bg-background text-primary focus:outline-hidden focus:ring-2 focus:ring-secondary/30 transition cursor-pointer"
            />
          </div>

          {/* Reset Date Range Button */}
          <button
            type="button"
            onClick={handleResetDates}
            title={language === 'ar' ? 'إعادة ضبط الفترة الافتراضية' : 'Reset to default date range (-7 to +14 days)'}
            className="p-1.5 rounded-lg border border-border hover:bg-slate-100 text-text-muted hover:text-text transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bookings Section */}
      {isFrontDeskLoading ? (
        <div className="space-y-4">
          <LoadingState
            rows={6}
            message={
              language === 'ar'
                ? 'جاري استدعاء دالة الحجوزات get_front_desk_bookings من Supabase...'
                : 'Executing get_front_desk_bookings RPC on Supabase...'
            }
          />
        </div>
      ) : frontDeskError ? (
        <div className="space-y-4">
          <ErrorState
            title={
              language === 'ar'
                ? 'فشل استدعاء دالة الحجوزات من Supabase'
                : 'Failed to Execute get_front_desk_bookings RPC'
            }
            message={frontDeskError}
            onRetry={() =>
              fetchFrontDeskBookings(frontDeskDateRange.from, frontDeskDateRange.to)
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-primary flex items-center gap-2">
              <ConciergeBell className="w-5 h-5 text-secondary" />
              <span>
                {language === 'ar'
                  ? 'سجلات الحجوزات المسترجعة'
                  : 'Front Desk Bookings (get_front_desk_bookings)'}{' '}
                ({frontDeskBookings.length})
              </span>
            </h3>
          </div>

          <DataTable<FrontDeskBooking>
            data={frontDeskBookings}
            columns={columns}
            keyExtractor={(b) => b.booking_id}
            searchable={true}
            searchKeys={['guest_name', 'room_number', 'status']}
            searchPlaceholder={
              language === 'ar'
                ? 'ابحث باسم النزيل أو رقم الغرفة...'
                : 'Search by guest name or room number...'
            }
            pageSize={8}
            emptyTitle={
              language === 'ar'
                ? 'لا توجد حجوزات في الفترة المحددة'
                : 'Zero Bookings in Date Range'
            }
            emptyDescription={
              language === 'ar'
                ? `لم تُرجع دالة get_front_desk_bookings أي حجوزات بين ${frontDeskDateRange.from} و ${frontDeskDateRange.to}.`
                : `The get_front_desk_bookings function returned 0 rows between ${frontDeskDateRange.from} and ${frontDeskDateRange.to}.`
            }
          />
        </div>
      )}
    </div>
  );
};
