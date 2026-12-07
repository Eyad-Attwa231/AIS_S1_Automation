import React, { useMemo } from 'react';
import {
  Wrench,
  PlusCircle,
  CheckCircle2,
  ShieldAlert,
  Info,
  Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SupabaseRoom } from '../types/hms';
import { StatusBadge } from '../components/common/StatusBadge';
import { StatCard } from '../components/common/StatCard';
import { DataTable, Column } from '../components/common/DataTable';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import { formatDateTime } from '../lib/utils';

export const Maintenance: React.FC = () => {
  const { realRooms, isRoomsLoading, roomsError, refreshRooms } = useApp();
  const { t, language } = useLanguage();

  // Show the count and list of rooms with status = maintenance from the real Supabase table
  const roomsInMaintenance = useMemo(() => {
    return realRooms.filter((r) => r.status === 'maintenance');
  }, [realRooms]);

  // Columns using ONLY real Supabase columns: id, room_number, room_type, floor, capacity, price_per_night, status, created_at
  const roomColumns: Column<SupabaseRoom>[] = [
    {
      key: 'room_number',
      header: t('roomNumber'),
      sortable: true,
      render: (r) => (
        <span className="font-bold text-primary">Room {r.room_number}</span>
      ),
    },
    {
      key: 'room_type',
      header: t('roomType'),
      render: (r) => <span className="text-xs">{r.room_type}</span>,
    },
    {
      key: 'floor',
      header: t('floor'),
      align: 'center',
      render: (r) => <span className="text-xs font-semibold">Floor {r.floor}</span>,
    },
    {
      key: 'capacity',
      header: language === 'ar' ? 'السعة' : 'Capacity',
      align: 'center',
      render: (r) => (
        <span className="text-xs text-text">
          {r.capacity} {r.capacity === 1 ? (language === 'ar' ? 'نزيل' : 'Guest') : (language === 'ar' ? 'نزلاء' : 'Guests')}
        </span>
      ),
    },
    {
      key: 'price_per_night',
      header: t('rate'),
      align: 'end',
      render: (r) => (
        <span className="text-xs font-semibold text-primary">
          {r.price_per_night} / night
        </span>
      ),
    },
    {
      key: 'status',
      header: t('status'),
      align: 'center',
      render: (r) => <StatusBadge status={r.status} size="sm" />,
    },
    {
      key: 'created_at',
      header: language === 'ar' ? 'تاريخ الإنشاء' : 'Created At',
      render: (r) => (
        <span className="text-xs text-text-muted flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-secondary" />
          {formatDateTime(r.created_at, language)}
        </span>
      ),
    },
  ];

  if (isRoomsLoading) {
    return (
      <div className="space-y-6">
        <LoadingState
          rows={5}
          message={
            language === 'ar'
              ? 'جاري جلب الغرف تحت الصيانة من Supabase...'
              : 'Loading maintenance rooms from Supabase...'
          }
        />
      </div>
    );
  }

  if (roomsError) {
    return (
      <div className="space-y-4">
        <ErrorState
          title={
            language === 'ar'
              ? 'فشل جلب بيانات الصيانة من Supabase'
              : 'Failed to Load Maintenance Data'
          }
          message={roomsError}
          onRetry={refreshRooms}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Notice Banner: Explains that Issue Logging is disabled with "Pending integration" */}
      <div className="p-4 rounded-xl bg-amber-50/80 border-2 border-amber-300 text-amber-950 flex items-start gap-3 shadow-xs">
        <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs md:text-sm text-amber-950 leading-relaxed">
          <strong className="font-semibold block mb-0.5">
            {language === 'ar'
              ? 'إدارة الصيانة (متصل بقائمة الغرف في Supabase - قراءة فقط)'
              : 'Maintenance Operations (Connected to Supabase Rooms Table - Read Only)'}
          </strong>
          {language === 'ar'
            ? 'يتم عرض إجمالي وقائمة الغرف المسجلة في جدول "rooms" بالحالة maintenance. نموذج تسجيل البلاغات معطل حالياً وموسوم بـ "Pending integration" لعدم وجود جدول مخصص لبلاغات الصيانة في قاعدة البيانات حتى الآن.'
            : 'Displaying real room records from the "rooms" table with status = maintenance. Issue logging is disabled and labelled "Pending integration" because no maintenance work orders table exists in the database yet.'}
        </div>
      </div>

      {/* Top action header & stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 max-w-lg">
          <StatCard
            title={language === 'ar' ? 'غرف تحت الصيانة' : 'Rooms in Maintenance'}
            value={roomsInMaintenance.length}
            accentColor="maintenance"
            icon={<Wrench className="w-5 h-5 text-rose-600" />}
            subtitle={
              language === 'ar'
                ? `من أصل ${realRooms.length} غرفة مسجلة`
                : `From ${realRooms.length} real rooms`
            }
          />

          <StatCard
            title={language === 'ar' ? 'جاهزية الغرف للتشغيل' : 'Operational Readiness'}
            value={
              <span dir="ltr" className="inline-flex items-center gap-1">
                <span>{realRooms.filter((r) => r.status === 'ready' || r.status === 'available').length}</span>
                <span className="text-text-muted font-normal">/</span>
                <span>{realRooms.length}</span>
              </span>
            }
            accentColor="ready"
            icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            subtitle="Available or Ready"
          />
        </div>

        {/* Issue Log Button: DISABLED with "Pending integration" label as required */}
        <button
          type="button"
          disabled
          title="Pending integration - maintenance table does not exist yet in database"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-200 text-slate-500 font-bold text-sm border border-slate-300 cursor-not-allowed select-none self-start sm:self-auto"
        >
          <PlusCircle className="w-5 h-5 text-slate-400" />
          <span>{t('logIssue')}</span>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-slate-300 text-slate-700 ms-1">
            Pending integration
          </span>
        </button>
      </div>

      {/* Rooms In Maintenance Table from real Supabase table */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-primary flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-600" />
          <span>
            {language === 'ar'
              ? 'الغرف الموجودة في حالة صيانة حالياً في قاعدة البيانات'
              : 'Rooms with status = maintenance in Supabase Table'} ({roomsInMaintenance.length})
          </span>
        </h3>

        <DataTable<SupabaseRoom>
          data={roomsInMaintenance}
          columns={roomColumns}
          keyExtractor={(r) => r.id}
          searchable={false}
          pageSize={5}
          emptyTitle={
            language === 'ar'
              ? 'لا توجد غرف تحت الصيانة في قاعدة البيانات'
              : 'Zero Out-of-Order Rooms in Supabase'
          }
          emptyDescription={
            language === 'ar'
              ? `لا توجد غرف مسجلة بالحالة "maintenance" في جدول rooms حالياً.`
              : `No rooms in the Supabase "rooms" table currently have status "maintenance".`
          }
          emptyIcon={<CheckCircle2 className="w-8 h-8 text-emerald-600" />}
        />
      </div>
    </div>
  );
};
