export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type CRMUser = {
  id: number;
  username: string;
  is_staff: boolean;
  role: "agent" | "manager" | "admin" | null;
  agent: { id: number; full_name: string } | null;
};

export type Client = {
  client_id: number;
  full_name: string;
  phone: string;
  email: string | null;
  source: "Phone" | "Instagram" | "WhatsApp" | "Walk-in";
  agent: number | null;
  is_archived: boolean;
  created_at: string;
};

export type Agent = {
  agent_id: number;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  user: number | null;
};

export type Service = {
  service_id: number;
  name: string;
  type: string;
  supplier: string;
  base_price: string;
  is_active: boolean;
  per_person: boolean;
};

export type TourService = { service: number; service_name: string; service_type: string; base_price: string; per_person: boolean; role: "included" | "hotel_option" | "optional" };
export type Tour = { id: number; name: string; destination: string; country: string; description: string; image_path: string; image_src: string | null; departure_date: string; return_date: string; seats_total: number; seats_left: number; is_active: boolean; tour_services: TourService[] };

export type BookingStatus =
  | "Draft"
  | "Awaiting payment"
  | "Confirmed"
  | "Completed"
  | "Cancelled";

export type BookingService = {
  service: number;
  service_name: string;
  quantity: number;
  price_at_booking: string;
};

export type Booking = {
  booking_id: number;
  client: number;
  client_name: string;
  agent: number;
  agent_name: string;
  departure_date: string;
  return_date: string;
  status: BookingStatus;
  tour: number | null;
  tour_name: string | null;
  travelers: number;
  seats_left: number | null;
  total_price: string;
  created_at: string;
  service_items: BookingService[];
};

export type Interaction = {
  interaction_id: number;
  client: number;
  client_name: string;
  agent: number;
  agent_name: string;
  type: "Call" | "Message" | "Meeting";
  note: string;
  interaction_date: string;
  follow_up_date: string | null;
  follow_up_done_at: string | null;
};

export type DashboardSummary = {
  clients_count: number;
  bookings_count: number;
  booking_status_counts: Record<string, number>;
  confirmed_completed_booking_value: string;
  upcoming_bookings: Booking[];
  upcoming_followups: Interaction[];
};
export type MyDaySummary = { today_followups: Interaction[]; unpaid_bookings: Booking[] };
