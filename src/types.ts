export type PlanId = 'free' | 'pro' | 'business';
export type BillingCycle = 'monthly' | 'yearly';
export type AppTab = 'home' | 'services' | 'plans' | 'profile';

export interface UserLimits {
  max_bots: number;
  max_buttons: number;
  show_branding: boolean;
  broadcast_cooldown_ms: number;
}

export interface UserProfile {
  tg_user_id: number;
  full_name: string;
  username: string | null;
  phone: string | null;
  is_registered: boolean;
  plan: PlanId;
  effective_plan: PlanId;
  plan_expires_at: string | null;
  is_expired: boolean;
  days_left: number;
  limits: UserLimits;
  last_broadcast_at: string | null;
  bots_count: number;
  is_admin: boolean;
}

export interface BotItem {
  id: string;
  owner_tg_id: number;
  bot_username: string;
  bot_name: string;
  start_text: string;
  ai_enabled?: boolean;
  ai_prompt?: string;
  miniapp_url?: string;
  is_active: boolean;
  created_at: string;
  users_count: number;
  buttons_count: number;
}

export interface BotButton {
  id: string;
  bot_id: string;
  label: string;
  reply_text: string;
  sort_order: number;
  created_at: string;
}

export interface PaymentItem {
  id: string;
  owner_tg_id?: number;
  plan: 'pro' | 'business';
  billing_cycle: BillingCycle;
  duration_days: number;
  base_amount: number;
  unique_amount: number;
  status: 'pending' | 'paid' | 'rejected' | 'expired';
  receipt_file_id?: string | null;
  expires_at: string;
  paid_at: string | null;
  created_at: string;
  owners?: {
    full_name: string;
    username: string | null;
    phone: string | null;
  };
}

export interface BotRequestItem {
  id: string;
  owner_tg_id?: number;
  file_name: string;
  file_size: number;
  note: string | null;
  status: 'new' | 'reviewed' | 'done';
  created_at: string;
  owners?: {
    full_name: string;
    username: string | null;
    phone: string | null;
    plan?: PlanId;
  };
}

export interface AppSettings {
  payment_card: string;
  card_holder: string;
  pro_monthly_price: number;
  pro_yearly_price: number;
  business_monthly_price: number;
  business_yearly_price: number;
  updated_at?: string | null;
  table_ready?: boolean;
}

export interface PlanPricingItem {
  id: PlanId;
  name?: string;
  monthlyPrice: number;
  yearlyPrice: number;
  yearlyBadge?: string;
}

export interface MeResponse {
  user: UserProfile;
  master_bot_username: string;
  payment_card: string;
  card_holder?: string;
  plans?: Partial<Record<PlanId, PlanPricingItem>>;
  payments: PaymentItem[];
  bot_requests: BotRequestItem[];
}

export interface AdminUserItem {
  tg_user_id: number;
  full_name: string;
  username: string | null;
  phone: string | null;
  is_registered: boolean;
  plan: PlanId;
  plan_expires_at: string | null;
  is_banned: boolean;
  created_at: string;
}

export interface AdminBotItem {
  id: string;
  owner_tg_id: number;
  bot_username: string;
  bot_name: string;
  is_active: boolean;
  created_at: string;
  owners?: {
    full_name: string;
    username: string | null;
  };
}

export interface AdminDashboardData {
  stats: {
    users_count: number;
    bots_count: number;
    active_bots_count: number;
    pending_payments_count: number;
    new_requests_count: number;
    revenue_total: number;
  };
  payments: PaymentItem[];
  requests: BotRequestItem[];
  users: AdminUserItem[];
  bots: AdminBotItem[];
  settings?: AppSettings;
}
