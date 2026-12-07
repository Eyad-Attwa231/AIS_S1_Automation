import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Paintbrush,
  CheckCircle2,
  Play,
  Check,
  Layers,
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

export const Housekeeping: React.FC = () => {
  const { realRooms, isRoomsLoading, roomsError, refreshRooms, updateRoomStatus } = useApp();
  const { t, language } = useLanguage();

  const [activeTab, setActiveTab] = useState<'all' | 'dirty' | 'cleaning' | 'ready'>('all');
  const [updatingRoomId, setUpdatingRoomId] = useState<string | null>(null);

  const handleUpdateStatus = async (roomId: string, newStatus: 'cleaning' | 'ready') => {
    if (updatingRoomId) return; // prevent double clicks
    setUpdatingRoomId(roomId);
    try {
      await updateRoomStatus(roomId, newStatus);
    } finally {
      setUpdatingRoomId(null);
    }
  };

  // Filter ONLY rooms from real Supabase table where status in (dirty, cleaning, ready)
  const housekeepingRooms = useMemo(() => {
    return realRooms.filter((r) => r.status === 'dirty' || r.status === 'cleaning' || r.status === 'ready');
  }, [realRooms]);

  const stats = useMemo(() => {
    const dirty = realRooms.filter((r) => r.status === 'dirty').length;
    const cleaning = realRooms.filter((r) => r.status === 'cleaning').length;
    const ready = realRooms.filter((r) => r.status === 'ready').length;
    return { dirty, cleaning, ready, total: dirty + cleaning + ready };
  }, [realRooms]);

  const displayedRooms = useMemo(() => {
    if (activeTab === 'all') return housekeepingRooms;
    return housekeepingRooms.filter((r) => r.status === activeTab);
  }, [housekeepingRooms, activeTab]);

  // Real columns from Supabase rooms table: id, room_number, room_type, floor, capacity, price_per_night, status, created_at
  const columns: Column<SupabaseRoom>[] = [
    {
      key: 'room_number',
      header: t('roomNumber'),
      sortable: true,
      render: (room) => (
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-primary/10 text-primary font-bold text-sm flex items-center justify-center">
            {room.room_number}
          </span>
          <div>
            <span className="font-semibold text-primary block leading-none">
              Room {room.room_number}
            </span>
            <span className="text-[11px] text-text-muted mt-0.5 block">
              Floor {room.floor} • {room.room_type}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'room_type',
      header: t('roomType'),
      sortable: true,
      render: (room) => <span className="font-medium text-text">{room.room_type}</span>,
    },
    {
      key: 'floor',
      header: t('floor'),
      sortable: true,
      align: 'center',
      render: (room) => (
        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
          <Layers className="w-3 h-3 text-secondary" />
          {language === 'ar' ? `طابق ${room.floor}` : `Floor ${room.floor}`}
        </span>
      ),
    },
    {
      key: 'capacity',
      header: language === 'ar' ? 'السعة' : 'Capacity',
      sortable: true,
      align: 'center',
      render: (room) => (
        <span className="text-xs font-medium text-text">
          {room.capacity} {room.capacity === 1 ? (language === 'ar' ? 'نزيل' : 'Guest') : (language === 'ar' ? 'نزلاء' : 'Guests')}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('status'),
      sortable: true,
      align: 'center',
      render: (room) => <StatusBadge status={room.status} size="md" />,
    },
    {
      key: 'created_at',
      header: language === 'ar' ? 'تاريخ الإنشاء' : 'Created At',
      sortable: true,
      render: (room) => (
        <span className="text-xs text-text-muted flex items-center gap-1">
          <Clock className="w-3 h-3 text-secondary" />
          {formatDateTime(room.created_at, language)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      align: 'end',
      render: (room) => (
        <div className="flex items-center justify-end gap-2">
          {/* Start Cleaning button for Dirty rooms: ENABLED (dirty -> cleaning) */}
          {room.status === 'dirty' && (
            <button
              type="button"
              disabled={updatingRoomId === room.id}
              onClick={() => handleUpdateStatus(room.id, 'cleaning')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              title={language === 'ar' ? 'بدء تنظيف الغرفة' : 'Start cleaning room'}
            >
              {updatingRoomId === room.id ? (
                <span className="w-3.5 h-3.5 border-2 border-white/60 border-t-white rounded-full animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>{t('startCleaning')}</span>
            </button>
          )}

          {/* Mark Ready button for Cleaning rooms: ENABLED (cleaning -> ready) */}
          {room.status === 'cleaning' && (
            <button
              type="button"
              disabled={updatingRoomId === room.id}
              onClick={() => handleUpdateStatus(room.id, 'ready')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              title={language === 'ar' ? 'اعتماد الغرفة كجاهزة' : 'Mark room inspected and ready'}
            >
              {updatingRoomId === room.id ? (
                <span className="w-3.5 h-3.5 border-2 border-white/60 border-t-white rounded-full animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              )}
              <span>{t('markReady')}</span>
            </button>
          )}

          {/* Ready rooms: Status info badge */}
          {room.status === 'ready' && (
            <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>{language === 'ar' ? 'معتمدة وجاهزة' : 'Inspected & Ready'}</span>
            </span>
          )}
        </div>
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
              ? 'جاري جلب غرف التدبير المنزلي من Supabase...'
              : 'Loading housekeeping rooms from Supabase...'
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
              ? 'فشل جلب بيانات التدبير المنزلي من Supabase'
              : 'Failed to Load Housekeeping Rooms'
          }
          message={roomsError}
          onRetry={refreshRooms}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Notice Banner: Start Cleaning & Mark Ready actions are enabled */}
      <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs md:text-sm text-blue-950 leading-relaxed">
          <strong className="font-semibold block mb-0.5">
            {language === 'ar'
              ? 'خدمة الغرف والتدبير المنزلي (تحديث مباشر لحالات الغرف في Supabase)'
              : 'Housekeeping Operations (Live Room Status Updates via Supabase)'}
          </strong>
          {language === 'ar'
            ? 'أزرار بدء التنظيف (Start Cleaning: dirty → cleaning) والاعتماد (Mark Ready: cleaning → ready) مفعلة وتُحدث عمود status في جدول rooms مباشرة.'
            : 'Start Cleaning (dirty → cleaning) and Mark Ready (cleaning → ready) actions are enabled and update the "status" column directly in the Supabase "rooms" table.'}
        </div>
      </div>

      {/* Housekeeping Metrics computed strictly from real Supabase rooms */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title={language === 'ar' ? 'غرف متسخة' : 'dirty'}
          value={stats.dirty}
          accentColor="dirty"
          icon={<Paintbrush className="w-5 h-5 text-amber-700" />}
          subtitle={language === 'ar' ? 'بانتظار دورة التنظيف' : 'Awaiting cleaning'}
          isActive={activeTab === 'dirty'}
          onClick={() => setActiveTab('dirty')}
        />

        <StatCard
          title={language === 'ar' ? 'قيد التنظيف' : 'cleaning'}
          value={stats.cleaning}
          accentColor="cleaning"
          icon={<Sparkles className="w-5 h-5 text-blue-600" />}
          subtitle={language === 'ar' ? 'أعمال النظافة جارية' : 'Cleaning in progress'}
          isActive={activeTab === 'cleaning'}
          onClick={() => setActiveTab('cleaning')}
        />

        <StatCard
          title={language === 'ar' ? 'غرف جاهزة' : 'ready'}
          value={stats.ready}
          accentColor="ready"
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          subtitle={language === 'ar' ? 'معتمدة ومفحوصة' : 'Certified ready for guests'}
          isActive={activeTab === 'ready'}
          onClick={() => setActiveTab('ready')}
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'all'
              ? 'bg-primary text-white shadow-xs'
              : 'text-text-muted hover:text-text hover:bg-slate-100'
          }`}
        >
          {language === 'ar' ? 'الكل' : 'all'} ({stats.total})
        </button>
        <button
          onClick={() => setActiveTab('dirty')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'dirty'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-text-muted hover:text-text hover:bg-slate-100'
          }`}
        >
          dirty ({stats.dirty})
        </button>
        <button
          onClick={() => setActiveTab('cleaning')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'cleaning'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-text-muted hover:text-text hover:bg-slate-100'
          }`}
        >
          cleaning ({stats.cleaning})
        </button>
        <button
          onClick={() => setActiveTab('ready')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'ready'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-text-muted hover:text-text hover:bg-slate-100'
          }`}
        >
          ready ({stats.ready})
        </button>
      </div>

      {/* Data Table */}
      <DataTable<SupabaseRoom>
        data={displayedRooms}
        columns={columns}
        keyExtractor={(r) => r.id}
        searchable={true}
        searchKeys={['room_number', 'room_type']}
        searchPlaceholder={t('searchPlaceholder')}
        pageSize={8}
        emptyTitle={
          stats.total === 0
            ? language === 'ar'
              ? 'لا توجد غرف بحاجة لتدبير منزلي حالياً'
              : 'No Housekeeping Turnover Required'
            : language === 'ar'
            ? 'لا توجد غرف في هذه الفئة'
            : 'No rooms in this category'
        }
        emptyDescription={
          stats.total === 0
            ? language === 'ar'
              ? 'جميع الغرف في قاعدة بيانات Supabase خالية من حالات dirty أو cleaning أو ready.'
              : 'No rooms in the Supabase "rooms" table currently have dirty, cleaning, or ready status.'
            : language === 'ar'
            ? 'لم يتم العثور على أي غرف تطابق هذا التبويب.'
            : 'No rooms found matching this status tab.'
        }
        emptyIcon={<Sparkles className="w-8 h-8 text-secondary" />}
      />
    </div>
  );
};
