// Strict Shared Project Database Contract v1

export type Role = 'guest' | 'employee' | 'admin';

export type RoomStatus =
  | 'available'
  | 'occupied'
  | 'dirty'
  | 'cleaning'
  | 'ready'
  | 'maintenance';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled';

export type GuestRequestStatus =
  | 'new'
  | 'classified'
  | 'processing'
  | 'resolved'
  | 'cancelled';

export type TaskStatus =
  | 'pending'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type Priority = 'low' | 'normal' | 'high' | 'urgent';

export type GuestRequestCategory =
  | 'housekeeping'
  | 'maintenance'
  | 'room_service'
  | 'complaint'
  | 'other';

export type Sentiment = 'positive' | 'neutral' | 'negative';

export type HotelServiceCategory = 'service' | 'facility' | 'policy';

// The 12 Shared Tables
export interface Profile {
  id: string;
  full_name?: string;
  phone?: string;
  role: Role;
  created_at?: string;
}

export interface Employee {
  id: string;
  profile_id: string;
  department_id: string | null;
  job_title?: string;
  is_active: boolean;
  created_at?: string;
  // Joined fields
  profile?: Profile;
  department?: Department;
}

export interface Department {
  id: string;
  name: string;
  description?: string;
  created_at?: string;
}

export interface Guest {
  id: string;
  profile_id: string;
  created_at?: string;
  profile?: Profile;
}

export interface Room {
  id: string;
  room_number: string;
  room_type: string;
  floor?: number;
  capacity?: number;
  price_per_night?: number;
  status: RoomStatus;
  created_at?: string;
}

export interface Booking {
  id: string;
  guest_id: string;
  room_id: string;
  check_in: string;
  check_out: string;
  total_price: number;
  status: BookingStatus;
  created_at?: string;
  room?: Room;
  guest?: Guest;
}

export interface GuestRequest {
  id: string;
  guest_id: string;
  room_id?: string | null;
  category?: GuestRequestCategory | null;
  description: string;
  priority?: Priority | null;
  status: GuestRequestStatus;
  ai_summary?: string | null;
  sentiment?: Sentiment | null;
  created_at?: string;
}

export interface Task {
  id: string;
  request_id?: string | null;
  department_id?: string | null;
  assigned_employee_id?: string | null;
  title: string;
  description?: string;
  priority: Priority;
  status: TaskStatus;
  due_at?: string | null;
  completed_at?: string | null;
  created_at?: string;
}

export interface Feedback {
  id: string;
  guest_id: string;
  booking_id?: string | null;
  rating: number; // 1-5
  comment?: string;
  sentiment?: Sentiment | null;
  created_at?: string;
}

export interface Shift {
  id: string;
  employee_id: string;
  start_time: string;
  end_time: string;
  notes?: string;
  created_at?: string;
  employee?: Employee;
}

export interface Notification {
  id: string;
  profile_id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface HotelService {
  id: string;
  category: HotelServiceCategory;
  name_en: string;
  name_ar: string;
  description_en?: string;
  description_ar?: string;
  hours?: string;
  is_active: boolean;
  sort_order?: number;
  created_at?: string;
}
