import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  SupabaseRoom,
  RoomStatus,
  FrontDeskBooking,
  SupabaseShift,
  HandoverDraft,
} from '../types/hms';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getDefaultDateRange } from '../lib/utils';

interface NotificationToast {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

interface AppContextType {
  // Real Rooms State
  realRooms: SupabaseRoom[];
  isRoomsLoading: boolean;
  roomsError: string | null;
  refreshRooms: () => Promise<void>;
  isRoomsLive: boolean;

  // Real Front Desk Bookings State (via get_front_desk_bookings RPC)
  frontDeskBookings: FrontDeskBooking[];
  isFrontDeskLoading: boolean;
  frontDeskError: string | null;
  isFrontDeskLive: boolean;
  fetchFrontDeskBookings: (p_from: string, p_to: string) => Promise<void>;
  frontDeskDateRange: { from: string; to: string };
  setFrontDeskDateRange: React.Dispatch<React.SetStateAction<{ from: string; to: string }>>;

  // Real Shifts State
  realShifts: SupabaseShift[];
  isShiftsLoading: boolean;
  shiftsError: string | null;
  refreshShifts: () => Promise<void>;
  isShiftsLive: boolean;

  // Handover Draft (Local draft only, never saved to DB)
  handoverDraft: HandoverDraft;
  updateHandoverDraft: (partial: Partial<HandoverDraft>) => void;
  clearHandoverDraft: () => void;

  // Toasts
  toasts: NotificationToast[];
  dismissToast: (id: string) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

  // Refresh all real data
  refreshAllData: () => Promise<void>;

  // Real Room Status Update (ONLY status column of ONE room)
  updateRoomStatus: (roomId: string, newStatus: RoomStatus) => Promise<{ success: boolean; error?: string }>;
}

const DEFAULT_HANDOVER_DRAFT: HandoverDraft = {
  shiftId: 'cairo-morning',
  reportingPerson: '',
  timestamp: new Date().toISOString(),
  keyIncidents: '',
  vipGuestsNotes: '',
  pendingHousekeeping: '',
  pendingMaintenance: '',
  cashDiscrepancies: '',
  generalNotes: '',
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Rooms state from Supabase
  const [realRooms, setRealRooms] = useState<SupabaseRoom[]>([]);
  const [isRoomsLoading, setIsRoomsLoading] = useState<boolean>(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [isRoomsLive, setIsRoomsLive] = useState<boolean>(false);

  // Front Desk Date Range: default from 7 days before today to 14 days after today
  const [frontDeskDateRange, setFrontDeskDateRange] = useState<{ from: string; to: string }>(
    getDefaultDateRange
  );

  // Front Desk Bookings state from Supabase RPC get_front_desk_bookings
  const [frontDeskBookings, setFrontDeskBookings] = useState<FrontDeskBooking[]>([]);
  const [isFrontDeskLoading, setIsFrontDeskLoading] = useState<boolean>(true);
  const [frontDeskError, setFrontDeskError] = useState<string | null>(null);
  const [isFrontDeskLive, setIsFrontDeskLive] = useState<boolean>(false);

  // Shifts state from Supabase
  const [realShifts, setRealShifts] = useState<SupabaseShift[]>([]);
  const [isShiftsLoading, setIsShiftsLoading] = useState<boolean>(true);
  const [shiftsError, setShiftsError] = useState<string | null>(null);
  const [isShiftsLive, setIsShiftsLive] = useState<boolean>(false);

  // Handover draft - strictly in memory/local storage, not saved to database
  const [handoverDraft, setHandoverDraft] = useState<HandoverDraft>(() => {
    try {
      const saved = localStorage.getItem('hms_handover_draft');
      return saved ? JSON.parse(saved) : DEFAULT_HANDOVER_DRAFT;
    } catch {
      return DEFAULT_HANDOVER_DRAFT;
    }
  });

  const [toasts, setToasts] = useState<NotificationToast[]>([]);

  // 1. Fetch Rooms from Supabase
  const refreshRooms = async () => {
    setIsRoomsLoading(true);
    setRoomsError(null);

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('rooms')
          .select('id, room_number, room_type, floor, capacity, price_per_night, status, created_at')
          .order('room_number', { ascending: true });

        if (error) throw new Error(error.message);

        setRealRooms((data || []) as SupabaseRoom[]);
        setIsRoomsLive(true);
      } catch (err: any) {
        console.error('Supabase rooms query error:', err);
        setRoomsError(err?.message || 'Failed to fetch rooms from Supabase');
        setIsRoomsLive(false);
      } finally {
        setIsRoomsLoading(false);
      }
    } else {
      setIsRoomsLive(false);
      setRoomsError('Supabase is not configured.');
      setIsRoomsLoading(false);
    }
  };

  // 2. Fetch Front Desk Bookings from Supabase RPC: get_front_desk_bookings
  const fetchFrontDeskBookings = useCallback(async (p_from: string, p_to: string) => {
    setIsFrontDeskLoading(true);
    setFrontDeskError(null);

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.rpc('get_front_desk_bookings', {
          p_from,
          p_to,
        });

        if (error) throw new Error(error.message);

        setFrontDeskBookings((data || []) as FrontDeskBooking[]);
        setIsFrontDeskLive(true);
      } catch (err: any) {
        console.error('Supabase RPC get_front_desk_bookings error:', err);
        setFrontDeskError(err?.message || 'Failed to fetch bookings from Supabase RPC');
        setIsFrontDeskLive(false);
      } finally {
        setIsFrontDeskLoading(false);
      }
    } else {
      setIsFrontDeskLive(false);
      setFrontDeskError('Supabase is not configured.');
      setIsFrontDeskLoading(false);
    }
  }, []);

  // 3. Fetch Shifts from Supabase
  const refreshShifts = async () => {
    setIsShiftsLoading(true);
    setShiftsError(null);

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('shifts')
          .select(`
            id,
            start_time,
            end_time,
            notes,
            created_at,
            employees (
              job_title,
              profiles (
                full_name
              ),
              departments (
                name
              )
            )
          `)
          .order('start_time', { ascending: true });

        if (error) throw new Error(error.message);

        setRealShifts((data || []) as unknown as SupabaseShift[]);
        setIsShiftsLive(true);
      } catch (err: any) {
        console.error('Supabase shifts query error:', err);
        setShiftsError(err?.message || 'Failed to fetch shifts from Supabase');
        setIsShiftsLive(false);
      } finally {
        setIsShiftsLoading(false);
      }
    } else {
      setIsShiftsLive(false);
      setShiftsError('Supabase is not configured.');
      setIsShiftsLoading(false);
    }
  };

  const refreshAllData = async () => {
    await Promise.all([
      refreshRooms(),
      fetchFrontDeskBookings(frontDeskDateRange.from, frontDeskDateRange.to),
      refreshShifts(),
    ]);
  };

  // Initial load
  useEffect(() => {
    refreshRooms();
    fetchFrontDeskBookings(frontDeskDateRange.from, frontDeskDateRange.to);
    refreshShifts();
  }, [fetchFrontDeskBookings]); // only on mount

  const showToast = (message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      dismissToast(id);
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Handover draft management (strictly draft, never saved to DB)
  const updateHandoverDraft = (partial: Partial<HandoverDraft>) => {
    setHandoverDraft((prev) => {
      const updated = { ...prev, ...partial, timestamp: new Date().toISOString() };
      try {
        localStorage.setItem('hms_handover_draft', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });
  };

  const clearHandoverDraft = () => {
    const emptyDraft: HandoverDraft = {
      shiftId: 'cairo-morning',
      reportingPerson: '',
      timestamp: new Date().toISOString(),
      keyIncidents: '',
      vipGuestsNotes: '',
      pendingHousekeeping: '',
      pendingMaintenance: '',
      cashDiscrepancies: '',
      generalNotes: '',
    };
    setHandoverDraft(emptyDraft);
    localStorage.removeItem('hms_handover_draft');
    showToast('Handover draft reset to empty template', 'info');
  };

  // Update ONLY the "status" column of ONE room with RLS check
  const updateRoomStatus = async (
    roomId: string,
    newStatus: RoomStatus
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured || !supabase) {
      const errorMsg = 'Supabase client is not configured';
      showToast(errorMsg, 'error');
      return { success: false, error: errorMsg };
    }

    try {
      // Rule: update ONLY the "status" column of ONE room
      const { data, error } = await supabase
        .from('rooms')
        .update({ status: newStatus })
        .eq('id', roomId)
        .select();

      if (error) {
        showToast(error.message, 'error');
        return { success: false, error: error.message };
      }

      // The RLS silently updates 0 rows when the user is not allowed
      if (!data || data.length === 0) {
        const errorMsg = 'Not allowed or room not found';
        showToast(errorMsg, 'error');
        return { success: false, error: errorMsg };
      }

      if (data.length === 1) {
        showToast(`Room status updated to "${newStatus}"`, 'success');
        // Re-fetch rooms from Supabase so all counters, badges and sidebar update from real data
        await refreshRooms();
        return { success: true };
      }

      return { success: true };
    } catch (err: any) {
      const errorMsg = err?.message || 'Failed to update room status';
      showToast(errorMsg, 'error');
      return { success: false, error: errorMsg };
    }
  };

  return (
    <AppContext.Provider
      value={{
        realRooms,
        isRoomsLoading,
        roomsError,
        refreshRooms,
        isRoomsLive,
        frontDeskBookings,
        isFrontDeskLoading,
        frontDeskError,
        isFrontDeskLive,
        fetchFrontDeskBookings,
        frontDeskDateRange,
        setFrontDeskDateRange,
        realShifts,
        isShiftsLoading,
        shiftsError,
        refreshShifts,
        isShiftsLive,
        handoverDraft,
        updateHandoverDraft,
        clearHandoverDraft,
        toasts,
        dismissToast,
        showToast,
        refreshAllData,
        updateRoomStatus,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
