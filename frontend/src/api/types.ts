export type EventCategory = "FAMILIA" | "SERVICO" | "AMIGOS" | "OUTRO";
export type RegistrationMode = "CLOSED_LIST" | "OPEN_REGISTRATION";
export type NotificationChannel = "email" | "whatsapp" | "sms";

export interface WishlistItem {
  title: string;
  url?: string | null;
  notes?: string | null;
}

export interface UserOut {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  phone_e164: string | null;
  created_at: string;
}

export interface AuthResponse {
  user: UserOut;
  access_token: string;
  refresh_token: string;
}

export interface ParticipantAdmin {
  id: string;
  display_name: string;
  email: string | null;
  phone_e164: string | null;
  access_code: string;
  has_pin: boolean;
  has_drawn: boolean;
  has_hints: boolean;
  has_user_account: boolean;
  is_organizer: boolean;
  is_event_creator: boolean;
  code_sent_at: string | null;
  last_notification_status: string | null;
  last_notification_error: string | null;
}

export interface EventAlert {
  id: string;
  title: string;
  message: string;
  scheduled_for: string;
  channels: string[];
  status: string;
  dispatched_at: string | null;
}

export interface EventOut {
  id: string;
  code: string;
  organizer_user_id: string;
  title: string;
  location?: string;
  description: string;
  category: EventCategory;
  price_min_cents: number | null;
  price_max_cents: number | null;
  currency: string;
  timezone: string;
  event_at: string;
  public_reveal_at: string;
  registration_mode: RegistrationMode;
  registration_closes_at: string | null;
  status: string;
  locked_at: string | null;
  forced_draw_at: string | null;
  is_archived: boolean;
  participant_count: number;
  drawn_count: number;
  is_organizer: boolean;
  is_event_creator?: boolean;
  my_participant_id: string | null;
  participants: ParticipantAdmin[] | null;
  alerts: EventAlert[] | null;
}

export interface CycleNode {
  participant_id: string;
  display_name: string;
  receiver_id: string | null;
  receiver_name: string | null;
  drawn_by_mode: string | null;
  drawn_at: string | null;
}

export interface AdminDrawsResponse {
  event_id: string;
  total_participants: number;
  drawn_count: number;
  is_complete: boolean;
  revealed: boolean;
  organizer_also_participates: boolean;
  chains: CycleNode[][];
}

export interface PartyState {
  started: boolean;
  starter_participant_id: string | null;
  starter_name: string | null;
  visited_participant_ids: string[];
  completed: boolean;
  total_participants: number;
  participants: { id: string; display_name: string }[];
}

export interface PublicRevealEntry {
  giver_name: string;
  receiver_name: string | null;
  drawn_by_mode: string | null;
  gift_hints: string;
  wishlist_items: WishlistItem[];
  clothing_size: string | null;
  shoe_size: string | null;
  avoid_gifts: string;
}

export interface PublicEventOut {
  code: string;
  title: string;
  location?: string;
  description: string;
  category: EventCategory;
  price_min_cents: number | null;
  price_max_cents: number | null;
  currency: string;
  timezone: string;
  event_at: string;
  public_reveal_at: string;
  registration_mode: RegistrationMode;
  registration_closes_at: string | null;
  status: string;
  can_register: boolean;
  is_public_revealed: boolean;
  is_archived: boolean;
  participant_count: number;
  participant_names: string[];
  public_reveal: {
    is_complete: boolean;
    chains: CycleNode[][];
    entries: PublicRevealEntry[];
  } | null;
  is_viewer_participant?: boolean;
  is_viewer_organizer?: boolean;
  viewer_event_id?: string | null;
}

export interface ParticipantAccessOut {
  step: "AUTHENTICATED" | "SETUP_PIN" | "VERIFY_PIN";
  step_token?: string | null;
  participant_token?: string | null;
  event_code: string;
  participant_name: string;
  event_title: string;
}

export interface ParticipantMeOut {
  participant_id: string;
  event_id: string;
  event_code: string;
  event_title: string;
  event_location?: string;
  event_description: string;
  event_category: string;
  price_min_cents: number | null;
  price_max_cents: number | null;
  currency: string;
  timezone: string;
  event_at: string;
  public_reveal_at: string;
  event_status: string;
  display_name: string;
  email: string | null;
  phone_e164: string | null;
  access_code: string;
  gift_hints: string;
  wishlist_items: WishlistItem[];
  clothing_size: string | null;
  shoe_size: string | null;
  avoid_gifts: string;
  has_drawn: boolean;
  can_draw: boolean;
  can_edit_hints: boolean;
}

export interface MatchOut {
  receiver_name: string;
  gift_hints: string;
  wishlist_items: WishlistItem[];
  clothing_size: string | null;
  shoe_size: string | null;
  avoid_gifts: string;
  drawn_at: string;
  drawn_by_mode: string;
}

export interface SecretQuestion {
  id: string;
  question_text: string;
  answer_text: string | null;
  asked_at: string;
  answered_at: string | null;
}

export interface SecretMailOut {
  can_ask: boolean;
  sent_questions: SecretQuestion[];
  received_questions: SecretQuestion[];
}

export interface OutboxEntry {
  id: string;
  participant_id: string | null;
  participant_name: string | null;
  channel: string;
  recipient: string;
  subject: string | null;
  status: string;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
  created_at: string;
}
