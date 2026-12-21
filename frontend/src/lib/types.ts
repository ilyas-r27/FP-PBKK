export type Role = "STUDENT" | "LECTURER" | "ADMIN";

export type BookingStatus =
  | "PENDING_LECTURER"
  | "PENDING_ADMIN"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "COMPLETED";

export interface User {
  id: string;
  email: string;
  name: string;
  nrpNip: string;
  role: Role;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface Room {
  id: string;
  code: string;
  name: string;
  building: string;
  floor: number;
  capacity: number;
  isActive: boolean;
  facilities: { id: number; name: string }[];
  photos: { id: string; fileName: string }[];
}

export interface Equipment {
  id: string;
  name: string;
  description: string | null;
  totalQuantity: number;
  photoFileName: string | null;
  isActive: boolean;
}

export interface EquipmentAvailability {
  id: string;
  name: string;
  totalQuantity: number;
  inUse: number;
  available: number;
}

export interface HistoryEntry {
  id: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  note: string | null;
  createdAt: string;
  actor: { id: string; name: string; role: Role } | null;
}

export interface Booking {
  id: string;
  code: string;
  startAt: string;
  endAt: string;
  purpose: string;
  attendees: number;
  status: BookingStatus;
  letterFileName: string | null;
  rejectionReason: string | null;
  seriesId: string | null;
  requesterId: string;
  supervisorId: string | null;
  roomId: string;
  createdAt: string;
  room: { id: string; code: string; name: string; building: string; capacity: number };
  requester: { id: string; name: string; email: string; nrpNip: string; role: Role };
  supervisor: { id: string; name: string; email: string } | null;
  equipment: { equipmentId: string; quantity: number; equipment: { id: string; name: string } }[];
  history?: HistoryEntry[];
}

export interface ScheduleItem {
  id: string;
  code: string;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  purpose: string;
  requester: { name: string };
}

export interface DashboardData {
  period: { name: string; from: string; to: string; days: number };
  totals: { bookings: number; pendingAdmin: number; pendingLecturer: number };
  byStatus: Record<BookingStatus, number>;
  utilization: { roomId: string; code: string; name: string; bookedHours: number; percent: number }[];
  topRooms: { code: string; name: string; count: number }[];
  topEquipment: { name: string; quantity: number }[];
  perDay: { date: string; total: number; approved: number }[];
}
