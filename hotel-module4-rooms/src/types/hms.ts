// Exact lowercase status values as specified
export type RoomStatus =
  | 'available'
  | 'occupied'
  | 'dirty'
  | 'cleaning'
  | 'ready'
  | 'maintenance';

export type RoomType =
  | 'Standard'
  | 'Deluxe'
  | 'Suite'
  | 'Standard King'
  | 'Standard Twin'
  | 'Deluxe Suite'
  | 'Executive Suite'
  | 'Presidential Suite'
  | string;

/**
 * Real Supabase "rooms" Table Schema
 * Columns: id, room_number, room_type, floor, capacity, price_per_night, status, created_at
 */
export interface SupabaseRoom {
  id: string;
  room_number: string;
  room_type: string;
  floor: number;
  capacity: number;
  price_per_night: number;
  status: RoomStatus;
  created_at: string;
  [key: string]: any;
}

/**
 * Real Supabase RPC "get_front_desk_bookings" Schema
 * Exactly returns: booking_id, room_id, room_number, guest_name, check_in, check_out, status
 */
export interface FrontDeskBooking {
  booking_id: string;
  room_id: string;
  room_number: string;
  guest_name: string;
  check_in: string; // YYYY-MM-DD
  check_out: string; // YYYY-MM-DD
  status: string; // raw lowercase: confirmed, checked_in, checked_out, cancelled, pending
}

/**
 * Real Supabase "bookings" Table Schema
 * Columns: id, room_id, guest_id, check_in, check_out, status, total_price, created_at
 * Joined with:
 *   - rooms (room_number)
 *   - guests -> profiles (full_name)
 */
export interface SupabaseBooking {
  id: string;
  room_id?: string;
  guest_id?: string;
  check_in: string; // date string 'YYYY-MM-DD'
  check_out: string; // date string 'YYYY-MM-DD'
  status: string; // raw lowercase status (e.g. 'confirmed', 'checked_in', 'checked_out', 'cancelled')
  total_price: number;
  created_at: string;
  rooms?: { room_number: string } | { room_number: string }[] | null;
  guests?:
    | {
        profiles?: { full_name: string } | { full_name: string }[] | null;
      }
    | {
        profiles?: { full_name: string } | { full_name: string }[] | null;
      }[]
    | null;
  [key: string]: any;
}

/**
 * Real Supabase "shifts" Table Schema
 * Columns: id, employee_id, start_time, end_time, notes, created_at
 * Joined with:
 *   - employees -> profiles (full_name)
 *   - employees -> departments (name)
 *   - employees.job_title
 */
export interface SupabaseShift {
  id: string;
  employee_id?: string;
  start_time: string; // timestamptz
  end_time: string; // timestamptz
  notes?: string | null;
  created_at: string;
  employees?:
    | {
        job_title: string;
        profiles?: { full_name: string } | { full_name: string }[] | null;
        departments?: { name: string } | { name: string }[] | null;
      }
    | {
        job_title: string;
        profiles?: { full_name: string } | { full_name: string }[] | null;
        departments?: { name: string } | { name: string }[] | null;
      }[]
    | null;
  [key: string]: any;
}

// Backward-compatible mock definitions
export interface Room {
  id: string;
  roomNumber: string;
  type: RoomType;
  status: RoomStatus;
  floor: number;
  bedCount: number;
  ratePerNight: number;
  lastUpdated: string;
  notes?: string;
  assignedStaff?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

export interface Booking {
  id: string;
  bookingRef: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  roomNumber: string;
  roomType: RoomType;
  checkInDate: string;
  checkOutDate: string;
  totalNights: number;
  status: 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  paymentStatus: 'paid' | 'pending' | 'partially_paid';
}

export type ShiftType = 'morning' | 'evening' | 'night';

export interface ShiftEmployee {
  id: string;
  name: string;
  role: string;
  phone: string;
  avatar?: string;
}

export interface Shift {
  id: string;
  shiftType: ShiftType;
  title: string;
  startTime: string;
  endTime: string;
  leadSupervisor: string;
  employees: ShiftEmployee[];
  assignedZone: string;
  active: boolean;
}

export interface MaintenanceIssue {
  id: string;
  roomNumber: string;
  category: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  description: string;
  reportedBy: string;
  reportedAt: string;
  status: 'open' | 'in_progress' | 'resolved';
  resolvedAt?: string;
  resolutionNotes?: string;
}

export interface HandoverDraft {
  shiftId: string;
  reportingPerson: string;
  timestamp: string;
  keyIncidents: string;
  vipGuestsNotes: string;
  pendingHousekeeping: string;
  pendingMaintenance: string;
  cashDiscrepancies: string;
  generalNotes: string;
}

export type Language = 'en' | 'ar';
