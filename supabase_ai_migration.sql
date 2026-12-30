-- UzHosting / BotHost Uz — Supabase (PostgreSQL) AI & Master Bot konstruktor migratsiyasi
-- Mavjud jonli bazaga zarar yetkazmaydi (idempotent).
-- Supabase -> SQL Editor bo'limiga nusxalab "Run" bosing.

-- 1. bots jadvaliga Groq AI ustunlarini qo'shish
alter table public.bots
  add column if not exists ai_enabled boolean not null default false,
  add column if not exists ai_prompt text not null default '',
  add column if not exists miniapp_config jsonb;

-- 2. Master Bot ko'p bosqichli suhbat holatlari (serverless xotirasi)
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

alter table public.user_states enable row level security;
revoke all on public.user_states from anon, authenticated;
