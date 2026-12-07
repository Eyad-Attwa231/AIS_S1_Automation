import React, { useState, useEffect } from 'react';
import {
  SlidersHorizontal,
  ArrowRight,
  Info,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SupabaseRoom, RoomStatus } from '../types/hms';
import { StatusBadge } from '../components/common/StatusBadge';
import { DataTable, Column } from '../components/common/DataTable';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { formatDateTime } from '../lib/utils';

interface RoomStatusMgmtProps {
  initialRoomNumber?: string | null;
}

// Available target statuses: strictly exclude "occupied" (only set by check-in)
const ALLOWED_STATUS_TARGETS: RoomStatus[] = [
  'available',
  'dirty',
  'cleaning',
  'ready',
  'maintenance',
];

export const RoomStatusMgmt: React.FC<RoomStatusMgmtProps> = ({ initialRoomNumber }) => {
  const { realRooms, isRoomsLoading, roomsError, refreshRooms, updateRoomStatus } = useApp();
  const { t, language } = useLanguage();

  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [proposedStatus, setProposedStatus] = useState<RoomStatus>('ready');
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Set selected room when real rooms arrive or initialRoomNumber is provided
  useEffect(() => {
    if (realRooms.length > 0) {
      if (initialRoomNumber) {
        const match = realRooms.find((r) => r.room_number === initialRoomNumber);
        if (match) {
          setSelectedRoomId(match.id);
          // If room is occupied, default proposed status to 'dirty' (since 'occupied' is not in targets)
          setProposedStatus(
            match.status === 'occupied' ? 'dirty' : match.status
          );
          return;
        }
      }
      if (!selectedRoomId || !realRooms.some((r) => r.id === selectedRoomId)) {
        setSelectedRoomId(realRooms[0].id);
        setProposedStatus(
          realRooms[0].status === 'occupied' ? 'dirty' : realRooms[0].status
        );
      }
    }
  }, [realRooms, initialRoomNumber, selectedRoomId]);

  const selectedRoom = realRooms.find((r) => r.id === selectedRoomId) || realRooms[0];

  const handleOpenConfirm = () => {
    if (isSaving || !selectedRoom) return;
    setIsConfirmOpen(true);
  };

  const handleConfirmStatusChange = async () => {
    if (!selectedRoom || isSaving) return;
    setIsSaving(true);
    try {
      const res = await updateRoomStatus(selectedRoom.id, proposedStatus);
      if (res.success) {
        setIsConfirmOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Columns for the Quick Room Selector Table using only real Supabase columns
  const columns: Column<SupabaseRoom>[] = [
    {
      key: 'room_number',
      header: t('roomNumber'),
      sortable: true,
      render: (r) => (
        <span className="font-bold text-primary">
          {language === 'ar' ? `غرفة ${r.room_number}` : `Room ${r.room_number}`}
        </span>
      ),
    },
    {
      key: 'room_type',
      header: t('roomType'),
      render: (r) => <span className="text-xs text-text">{r.room_type}</span>,
    },
    {
      key: 'floor',
      header: t('floor'),
      align: 'center',
      render: (r) => <span className="text-xs font-medium">Floor {r.floor}</span>,
    },
    {
      key: 'status',
      header: t('status'),
      align: 'center',
      render: (r) => <StatusBadge status={r.status} size="sm" />,
    },
    {
      key: 'action',
      header: language === 'ar' ? 'معاينة' : 'Inspect',
      align: 'end',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            // Strictly local state selection - does NOT write anything to database
            setSelectedRoomId(r.id);
            setProposedStatus(r.status === 'occupied' ? 'dirty' : r.status);
          }}
          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
            selectedRoom?.id === r.id
              ? 'bg-primary text-white shadow-2xs'
              : 'bg-slate-100 text-text hover:bg-slate-200'
          }`}
        >
          {selectedRoom?.id === r.id
            ? language === 'ar'
              ? 'محدد'
              : 'Selected'
            : language === 'ar'
            ? 'اختيار'
            : 'Select'}
        </button>
      ),
    },
  ];

  if (isRoomsLoading) {
    return (
      <div className="space-y-6">
        <LoadingState
          rows={6}
          message={
            language === 'ar'
              ? 'جاري جلب قائمة الغرف من Supabase...'
              : 'Loading rooms for status management from Supabase...'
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
              ? 'فشل جلب بيانات الغرف من Supabase'
              : 'Failed to Load Rooms from Supabase'
          }
          message={roomsError}
          onRetry={refreshRooms}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner explaining live room status updates */}
      <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs md:text-sm text-blue-900 leading-relaxed">
          <strong className="font-semibold block mb-0.5">
            {language === 'ar'
              ? 'إدارة حالات الغرف (تحديث مباشر في قاعدة بيانات Supabase)'
              : 'Room Status Management (Live Status Updates via Supabase)'}
          </strong>
          {language === 'ar'
            ? 'تطبيق تغيير الحالة مفعل مع طلب تأكيد مسبق. الحالات المسموحة: available, dirty, cleaning, ready, maintenance (لا تتوفر حالة occupied لأنها ترتبط بتسجيل الدخول).'
            : 'Status changes are enabled with confirmation. Permitted target statuses: available, dirty, cleaning, ready, maintenance ("occupied" is excluded as it is set only by check-in).'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Quick Room Picker List (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-secondary" />
            <span>{language === 'ar' ? 'اختر الغرفة للمعاينة' : 'Select Room from Supabase'}</span>
          </h3>

          <DataTable<SupabaseRoom>
            data={realRooms}
            columns={columns}
            keyExtractor={(r) => r.id}
            searchable={true}
            searchKeys={['room_number', 'room_type']}
            searchPlaceholder={t('searchPlaceholder')}
            pageSize={6}
            onRowClick={(r) => {
              setSelectedRoomId(r.id);
              setProposedStatus(r.status === 'occupied' ? 'dirty' : r.status);
            }}
          />
        </div>

        {/* Right: Active Room Status Control Card (7 cols) */}
        {selectedRoom && (
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-surface rounded-xl border border-border shadow-xs p-6 space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-border">
                <div>
                  <span className="text-xs font-semibold text-secondary uppercase tracking-wider">
                    {language === 'ar' ? 'الغرفة المحددة' : 'Selected Room'}
                  </span>
                  <div className="flex items-center gap-3 mt-1">
                    <h3 className="text-2xl font-black text-primary">
                      {language === 'ar' ? `غرفة ${selectedRoom.room_number}` : `Room ${selectedRoom.room_number}`}
                    </h3>
                    <StatusBadge status={selectedRoom.status} size="lg" />
                  </div>
                </div>

                <div className="text-xs text-text-muted text-end">
                  <span className="block font-medium">{selectedRoom.room_type}</span>
                  <span className="block mt-0.5">Floor {selectedRoom.floor} • {selectedRoom.price_per_night} / night</span>
                </div>
              </div>

              {/* Status Change Form */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-2">
                    {language === 'ar' ? 'الحالة المستهدفة (Target Status)' : 'Select Target Status (Lowercase)'}
                  </label>
                  <select
                    value={proposedStatus}
                    onChange={(e) => setProposedStatus(e.target.value as RoomStatus)}
                    disabled={isSaving}
                    className="w-full py-3 px-4 rounded-xl border-2 border-border bg-background/50 text-sm font-semibold text-primary focus:border-secondary transition cursor-pointer disabled:opacity-50"
                  >
                    {ALLOWED_STATUS_TARGETS.map((st) => (
                      <option key={st} value={st}>
                        {st} {st === selectedRoom.status ? '(Current)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Transition Preview */}
                <div className="p-4 rounded-xl bg-slate-50 border border-border flex items-center justify-between gap-3">
                  <div className="flex flex-col">
                    <span className="text-[11px] text-text-muted font-medium">
                      {language === 'ar' ? 'الحالة الحالية في قاعدة البيانات' : 'Current Database Status'}
                    </span>
                    <div className="mt-1">
                      <StatusBadge status={selectedRoom.status} size="sm" />
                    </div>
                  </div>

                  <ArrowRight className="w-5 h-5 text-secondary rtl:rotate-180" />

                  <div className="flex flex-col text-end">
                    <span className="text-[11px] text-text-muted font-medium">
                      {language === 'ar' ? 'الحالة المقترحة' : 'Proposed Status'}
                    </span>
                    <div className="mt-1">
                      <StatusBadge status={proposedStatus} size="sm" />
                    </div>
                  </div>
                </div>

                {/* Status Change Button: ENABLED with ConfirmDialog */}
                <div className="pt-2 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={handleOpenConfirm}
                    disabled={isSaving || selectedRoom.status === proposedStatus}
                    className="px-6 py-2.5 text-xs md:text-sm font-bold rounded-xl bg-primary hover:bg-primary-light text-white shadow-xs transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving ? (
                      <span className="w-4 h-4 border-2 border-white/60 border-t-white rounded-full animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    )}
                    <span>{language === 'ar' ? 'تطبيق تغيير الحالة' : 'Apply Status Change'}</span>
                  </button>
                </div>
              </div>

              {/* Room Metadata from real table (id, created_at, capacity) */}
              <div className="pt-4 border-t border-border text-xs text-text-muted flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-secondary" />
                  <span>
                    Created: {formatDateTime(selectedRoom.created_at, language)}
                  </span>
                </span>
                <span>
                  Capacity: <strong className="text-text">{selectedRoom.capacity} Guests</strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog before writing status change to database */}
      {selectedRoom && (
        <ConfirmDialog
          isOpen={isConfirmOpen}
          onClose={() => {
            if (!isSaving) setIsConfirmOpen(false);
          }}
          onConfirm={handleConfirmStatusChange}
          title={
            language === 'ar'
              ? `تأكيد تغيير حالة الغرفة ${selectedRoom.room_number}`
              : `Confirm Status Change: Room ${selectedRoom.room_number}`
          }
          message={
            <div className="space-y-3">
              <p>
                {language === 'ar'
                  ? `هل أنت متأكد من تغيير حالة الغرفة ${selectedRoom.room_number} من "${selectedRoom.status}" إلى "${proposedStatus}"؟ سيتم تحديث السجل مباشرة في قاعدة البيانات.`
                  : `Are you sure you want to change Room ${selectedRoom.room_number} status from "${selectedRoom.status}" to "${proposedStatus}"? This will update the database record.`}
              </p>
              <div className="p-3 rounded-lg bg-slate-50 border border-border flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-text-muted">{language === 'ar' ? 'الحالة الحالية:' : 'Current:'}</span>
                  <StatusBadge status={selectedRoom.status} size="sm" />
                </div>
                <ArrowRight className="w-4 h-4 text-secondary rtl:rotate-180" />
                <div className="flex items-center gap-2">
                  <span className="text-text-muted">{language === 'ar' ? 'الحالة المستهدفة:' : 'Target:'}</span>
                  <StatusBadge status={proposedStatus} size="sm" />
                </div>
              </div>
            </div>
          }
          confirmText={language === 'ar' ? 'تأكيد وحفظ التغيير' : 'Confirm & Apply'}
          cancelText={language === 'ar' ? 'إلغاء' : 'Cancel'}
          variant={proposedStatus === 'maintenance' ? 'danger' : proposedStatus === 'dirty' ? 'warning' : 'info'}
          isLoading={isSaving}
        />
      )}
    </div>
  );
};
