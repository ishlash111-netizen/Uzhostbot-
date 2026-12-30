-- BotHost Uz — Supabase (PostgreSQL) ma'lumotlar bazasi sxemasi
-- Ushbu faylni Supabase -> SQL Editor bo'limiga nusxalab "Run" bosing.

create extension if not exists "pgcrypto";

-- 1. Bot egalari (foydalanuvchilar)
create table if not exists public.owners (
  id uuid primary key default gen_random_uuid(),
  tg_user_id bigint not null unique,
  full_name text not null default '',
  username text,
  phone text,
  is_registered boolean not null default false,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  plan_expires_at timestamptz,
  is_banned boolean not null default false,
  last_broadcast_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_owners_tg_user_id on public.owners (tg_user_id);
create index if not exists idx_owners_plan_expires on public.owners (plan, plan_expires_at);

-- 2. Ulangan botlar
create table if not exists public.bots (
  id uuid primary key default gen_random_uuid(),
  owner_tg_id bigint not null references public.owners (tg_user_id) on delete cascade,
  bot_username text not null,
  bot_name text not null default '',
  encrypted_token text not null,
  webhook_secret text not null,
  start_text text not null default 'Assalomu alaykum! Botimizga xush kelibsiz.',
  ai_enabled boolean not null default false,
  ai_prompt text not null default '',
  miniapp_config jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_bots_owner_tg_id on public.bots (owner_tg_id);
create unique index if not exists idx_bots_username_unique on public.bots (lower(bot_username));

-- 3. Bot tugmalari (reply keyboard)
create table if not exists public.buttons (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bots (id) on delete cascade,
  label text not null,
  reply_text text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_buttons_bot_id_sort on public.buttons (bot_id, sort_order);

-- 4. Bot obunachilari
create table if not exists public.bot_users (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bots (id) on delete cascade,
  tg_user_id bigint not null,
  first_name text,
  username text,
  is_blocked boolean not null default false,
  joined_at timestamptz not null default now(),
  constraint uq_bot_users_bot_tg unique (bot_id, tg_user_id)
);

create index if not exists idx_bot_users_bot_id on public.bot_users (bot_id);
create index if not exists idx_bot_users_active on public.bot_users (bot_id, is_blocked);

-- 5. To'lovlar
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_tg_id bigint not null references public.owners (tg_user_id) on delete cascade,
  plan text not null check (plan in ('pro', 'business')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  duration_days integer not null default 30,
  base_amount integer not null,
  unique_amount integer not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected', 'expired')),
  receipt_file_id text,
  confirmed_by text,
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_owner on public.payments (owner_tg_id, created_at desc);
create index if not exists idx_payments_pending_amount on public.payments (status, unique_amount, expires_at);

-- 6. Bot fayli yuborish so'rovlari (faqat metadata saqlanadi)
create table if not exists public.bot_requests (
  id uuid primary key default gen_random_uuid(),
  owner_tg_id bigint not null references public.owners (tg_user_id) on delete cascade,
  file_name text not null,
  file_size bigint not null default 0,
  note text,
  status text not null default 'new' check (status in ('new', 'reviewed', 'done')),
  created_at timestamptz not null default now()
);

create index if not exists idx_bot_requests_owner on public.bot_requests (owner_tg_id, created_at desc);
create index if not exists idx_bot_requests_status on public.bot_requests (status, created_at desc);

-- 7. Platforma sozlamalari (karta raqami va tarif narxlari)
create table if not exists public.app_settings (
  id text primary key default 'default',
  payment_card text not null default '',
  card_holder text not null default '',
  pro_monthly_price integer not null default 20000 check (pro_monthly_price >= 1000),
  pro_yearly_price integer not null default 199000 check (pro_yearly_price >= 1000),
  business_monthly_price integer not null default 59000 check (business_monthly_price >= 1000),
  business_yearly_price integer not null default 590000 check (business_yearly_price >= 1000),
  updated_at timestamptz not null default now()
);

-- 8. Master Bot ko'p bosqichli suhbat holatlari (serverless xotirasi)
create table if not exists public.user_states (
  chat_id bigint primary key,
  step text not null default 'idle' check (
    step in (
      'idle',
      'awaiting_token',
      'awaiting_start_text',
      'awaiting_ai_prompt',
      'awaiting_ai_setup',
      'awaiting_button'
    )
  ),
  selected_bot_id uuid references public.bots (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_states_step on public.user_states (step);

-- RLS (Row Level Security) — barcha jadvallarni tashqi anon kirishidan yopamiz.
-- Backend service_role key bilan ishlagani uchun RLS'ni chetlab o'tib xavfsiz boshqaradi.
alter table public.owners enable row level security;
alter table public.bots enable row level security;
alter table public.buttons enable row level security;
alter table public.bot_users enable row level security;
alter table public.payments enable row level security;
alter table public.bot_requests enable row level security;
alter table public.app_settings enable row level security;
alter table public.user_states enable row level security;

-- Anon va authenticated rollarga to'g'ridan-to'g'ri ruxsat berilmaydi (faqat backend service_role)
revoke all on public.owners from anon, authenticated;
revoke all on public.bots from anon, authenticated;
revoke all on public.buttons from anon, authenticated;
revoke all on public.bot_users from anon, authenticated;
revoke all on public.payments from anon, authenticated;
revoke all on public.bot_requests from anon, authenticated;
revoke all on public.app_settings from anon, authenticated;
revoke all on public.user_states from anon, authenticated;

notify pgrst, 'reload schema';
