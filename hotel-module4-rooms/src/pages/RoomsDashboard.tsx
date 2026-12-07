import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CheckCircle2,
  Users,
  Paintbrush,
  Sparkles,
  Wrench,
  BedDouble,
  Layers,
  ArrowRight,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SupabaseRoom } from '../types/hms';
import { StatCard } from '../components/common/StatCard';
import { StatusBadge } from '../components/common/StatusBadge';
import { DataTable, Column } from '../components/common/DataTable';
import { Modal } from '../components/common/Modal';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import { formatDateTime } from '../lib/utils';

interface RoomsDashboardProps {
  onNavigateToStatusChange?: (roomNumber: string) => void;
}

export const RoomsDashboard: React.FC<RoomsDashboardProps> = ({ onNavigateToStatusChange }) => {
  const { realRooms, isRoomsLoading, roomsError, refreshRooms } = useApp();
  const { t, language } = useLanguage();

  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [selectedFloorFilter, setSelectedFloorFilter] = useState<string>('all');
  const [inspectRoom, setInspectRoom] = useState<SupabaseRoom | null>(null);

  // Probe limit 5 to log real column names to browser console on mount
  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      supabase
        .from('rooms')
        .select('*')
        .limit(5)
        .then(({ data, error }) => {
          if (!error && data && data.length > 0) {
            console.log('Exact Supabase "rooms" column names found:', Object.keys(data[0]));
            console.log('Sample row from Supabase:', data[0]);
          }
        });
    }
  }, []);

  // Status counts for stat cards calculated from real Supabase rooms
  const stats = useMemo(() => {
    const total = realRooms.length;
    const available = realRooms.filter((r) => r.status === 'available').length;
    const occupied = realRooms.filter((r) => r.status === 'occupied').length;
    const dirty = realRooms.filter((r) => r.status === 'dirty').length;
    const cleaning = realRooms.filter((r) => r.status === 'cleaning').length;
    const ready = realRooms.filter((r) => r.status === 'ready').length;
    const maintenance = realRooms.filter((r) => r.status === 'maintenance').length;
    const occupancyRate = total > 0 ? Math.round((occupied / total) * 100) : 0;

    return {
      total,
      available,
      occupied,
      dirty,
      cleaning,
      ready,
      maintenance,
      occupancyRate,
    };
  }, [realRooms]);

  // Dynamic floor options from fetched real rooms
  const floorOptions = useMemo(() => {
    const distinct = Array.from(new Set(realRooms.map((r) => r.floor))).sort((a, b) => a - b);
    return [
      { label: language === 'ar' ? 'جميع الطوابق' : 'All Floors', value: 'all' },
      ...distinct.map((fl) => ({
        label: language === 'ar' ? `الطابق ${fl}` : `Floor ${fl}`,
        value: String(fl),
      })),
    ];
  }, [realRooms, language]);

  // Filtered rooms based on dropdowns
  const filteredRooms = useMemo(() => {
    return realRooms.filter((room) => {
      const matchStatus =
        selectedStatusFilter === 'all' || room.status === selectedStatusFilter;
      const matchFloor =
        selectedFloorFilter === 'all' || String(room.floor) === selectedFloorFilter;
      return matchStatus && matchFloor;
    });
  }, [realRooms, selectedStatusFilter, selectedFloorFilter]);

  // Table Columns strictly mapped to REAL column names (id, room_number, room_type, floor, capacity, price_per_night, status, created_at)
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
              {language === 'ar' ? `غرفة ${room.room_number}` : `Room ${room.room_number}`}
            </span>
            <span className="text-[11px] text-text-muted mt-0.5 block">
              Floor {room.floor}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'room_type',
      header: t('roomType'),
      sortable: true,
      render: (room) => (
        <span className="font-medium text-text">{room.room_type}</span>
      ),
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
      key: 'price_per_night',
      header: t('rate'),
      sortable: true,
      align: 'end',
      render: (room) => (
        <span className="font-bold text-primary">
          {room.price_per_night}
          <span className="text-[11px] font-normal text-text-muted"> / night</span>
        </span>
      ),
    },
    {
      key: 'created_at',
      header: language === 'ar' ? 'تاريخ الإنشاء' : 'Created At',
      sortable: true,
      render: (room) => (
        <span className="text-xs text-text-muted">
          {formatDateTime(room.created_at, language)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      align: 'end',
      render: (room) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInspectRoom(room);
            }}
            className="p-1.5 rounded-lg text-text-muted hover:text-primary hover:bg-slate-100 transition"
            title="View Details"
          >
            <Eye className="w-4 h-4" />
          </button>
          {onNavigateToStatusChange && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                // Pure client-side UI navigation: does NOT write anything to database
                onNavigateToStatusChange(room.room_number);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-secondary hover:text-white hover:bg-secondary border border-secondary/30 transition shadow-2xs"
            >
              <span>{language === 'ar' ? 'تعديل' : 'Manage'}</span>
              <ArrowRight className="w-3 h-3 rtl:rotate-180" />
            </button>
          )}
        </div>
      ),
    },
  ];

  // While fetching from Supabase, display LoadingState
  if (isRoomsLoading) {
    return (
      <div className="space-y-6">
        <LoadingState
          rows={6}
          message={
            language === 'ar'
              ? 'جاري استرداد قائمة الغرف من قاعدة بيانات Supabase...'
              : 'Fetching real rooms records from Supabase...'
          }
        />
      </div>
    );
  }

  // If Supabase query fails, display ErrorState with the REAL error message
  if (roomsError) {
    return (
      <div className="space-y-4">
        <ErrorState
          title={
            language === 'ar'
              ? 'فشل جلب بيانات الغرف من Supabase'
              : 'Failed to Fetch Rooms from Supabase'
          }
          message={roomsError}
          onRetry={refreshRooms}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Stat Cards per Status */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
        {/* Available */}
        <StatCard
          title={language === 'ar' ? 'متاح' : 'Available'}
          value={stats.available}
          accentColor="available"
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          subtitle={`${stats.total > 0 ? Math.round((stats.available / stats.total) * 100) : 0}% of total`}
          isActive={selectedStatusFilter === 'available'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'available' ? 'all' : 'available'))
          }
        />

        {/* Occupied */}
        <StatCard
          title={language === 'ar' ? 'مشغول' : 'Occupied'}
          value={stats.occupied}
          accentColor="occupied"
          icon={<Users className="w-5 h-5 text-[#16324F]" />}
          subtitle={`${stats.occupancyRate}% occupancy`}
          isActive={selectedStatusFilter === 'occupied'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'occupied' ? 'all' : 'occupied'))
          }
        />

        {/* Dirty */}
        <StatCard
          title={language === 'ar' ? 'متسخ' : 'Dirty'}
          value={stats.dirty}
          accentColor="dirty"
          icon={<Paintbrush className="w-5 h-5 text-amber-700" />}
          subtitle="Awaiting clean"
          isActive={selectedStatusFilter === 'dirty'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'dirty' ? 'all' : 'dirty'))
          }
        />

        {/* Cleaning */}
        <StatCard
          title={language === 'ar' ? 'قيد التنظيف' : 'Cleaning'}
          value={stats.cleaning}
          accentColor="cleaning"
          icon={<Sparkles className="w-5 h-5 text-blue-600" />}
          subtitle="In progress"
          isActive={selectedStatusFilter === 'cleaning'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'cleaning' ? 'all' : 'cleaning'))
          }
        />

        {/* Ready */}
        <StatCard
          title={language === 'ar' ? 'جاهز' : 'Ready'}
          value={stats.ready}
          accentColor="ready"
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          subtitle="Inspected"
          isActive={selectedStatusFilter === 'ready'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'ready' ? 'all' : 'ready'))
          }
        />

        {/* Maintenance */}
        <StatCard
          title={language === 'ar' ? 'صيانة' : 'Maintenance'}
          value={stats.maintenance}
          accentColor="maintenance"
          icon={<Wrench className="w-5 h-5 text-rose-600" />}
          subtitle="Out of order"
          isActive={selectedStatusFilter === 'maintenance'}
          onClick={() =>
            setSelectedStatusFilter((prev) => (prev === 'maintenance' ? 'all' : 'maintenance'))
          }
        />
      </div>

      {/* 2. Rooms Table with Search, Status filter, Floor filter */}
      <div>
        <DataTable<SupabaseRoom>
          data={filteredRooms}
          columns={columns}
          keyExtractor={(r) => r.id}
          searchable={true}
          searchKeys={['room_number', 'room_type']}
          searchPlaceholder={t('searchPlaceholder')}
          filters={[
            {
              key: 'status-filter',
              label: t('status'),
              value: selectedStatusFilter,
              onChange: setSelectedStatusFilter,
              options: [
                { label: language === 'ar' ? 'جميع الحالات' : 'All Statuses', value: 'all' },
                { label: 'available', value: 'available' },
                { label: 'occupied', value: 'occupied' },
                { label: 'dirty', value: 'dirty' },
                { label: 'cleaning', value: 'cleaning' },
                { label: 'ready', value: 'ready' },
                { label: 'maintenance', value: 'maintenance' },
              ],
            },
            {
              key: 'floor-filter',
              label: t('floor'),
              value: selectedFloorFilter,
              onChange: setSelectedFloorFilter,
              options: floorOptions,
            },
          ]}
          hasActiveFilters={selectedStatusFilter !== 'all' || selectedFloorFilter !== 'all'}
          onResetFilters={() => {
            setSelectedStatusFilter('all');
            setSelectedFloorFilter('all');
          }}
          extraHeaderControls={
            <button
              type="button"
              onClick={() => refreshRooms()}
              title={language === 'ar' ? 'تحديث البيانات من Supabase' : 'Refresh live data from Supabase'}
              className="p-2 text-xs font-semibold rounded-lg border border-border bg-background hover:bg-slate-100 text-text transition flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-secondary" />
              <span className="hidden sm:inline">
                {language === 'ar' ? 'تحديث' : 'Refresh'}
              </span>
            </button>
          }
          pageSize={10}
          emptyTitle={language === 'ar' ? 'لم يتم العثور على أي غرف' : 'No rooms matching criteria'}
          emptyDescription={
            language === 'ar'
              ? 'يرجى تجربة البحث برقم آخر أو اختيار حالة مختلفة.'
              : 'Try clearing the status filter or searching for another room number.'
          }
          emptyIcon={<BedDouble className="w-8 h-8 text-secondary" />}
          onRowClick={(room) => setInspectRoom(room)}
        />
      </div>

      {/* Room Details Modal using only real columns */}
      {inspectRoom && (
        <Modal
          isOpen={Boolean(inspectRoom)}
          onClose={() => setInspectRoom(null)}
          title={
            <div className="flex items-center gap-2">
              <span>
                {language === 'ar'
                  ? `تفاصيل الغرفة ${inspectRoom.room_number}`
                  : `Room ${inspectRoom.room_number} Details`}
              </span>
              <StatusBadge status={inspectRoom.status} size="sm" />
            </div>
          }
          subtitle={`${inspectRoom.room_type} • Floor ${inspectRoom.floor}`}
          footer={
            <div className="flex items-center justify-between w-full">
              <span className="text-xs text-text-muted">
                Created: {formatDateTime(inspectRoom.created_at, language)}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInspectRoom(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-border bg-white hover:bg-slate-50 text-text"
                >
                  {t('cancel')}
                </button>
                {onNavigateToStatusChange && (
                  <button
                    type="button"
                    onClick={() => {
                      const num = inspectRoom.room_number;
                      setInspectRoom(null);
                      onNavigateToStatusChange(num);
                    }}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-secondary text-white hover:bg-secondary-dark shadow-xs"
                  >
                    {t('edit')}
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-border">
              <div>
                <p className="text-xs text-text-muted">{t('roomNumber')}</p>
                <p className="font-bold text-primary text-base">{inspectRoom.room_number}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">{t('roomType')}</p>
                <p className="font-semibold text-text">{inspectRoom.room_type}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">{t('floor')}</p>
                <p className="font-semibold text-text">Floor {inspectRoom.floor}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">{language === 'ar' ? 'السعة' : 'Capacity'}</p>
                <p className="font-semibold text-text">
                  {inspectRoom.capacity} {inspectRoom.capacity === 1 ? 'Guest' : 'Guests'}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">{t('rate')}</p>
                <p className="font-bold text-emerald-700">{inspectRoom.price_per_night} / night</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">{language === 'ar' ? 'معرف السجل' : 'Record ID'}</p>
                <p className="font-mono text-[11px] text-text-muted truncate" title={inspectRoom.id}>
                  {inspectRoom.id}
                </p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
