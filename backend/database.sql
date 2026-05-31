-- AeroResume Enterprise — Full Database Setup
-- Run this in Supabase SQL Editor

-- ── Tables ──
create table if not exists profiles (
  id        uuid primary key references auth.users(id) on delete cascade,
  name      text not null check (char_length(name) between 2 and 80),
  lang      text not null default 'en' check (lang in ('en','ar')),
  plan      text check (plan in ('starter','pro','elite')),
  role      text not null default 'user' check (role in ('user','premium','admin','superadmin')),
  usage     jsonb not null default '{}'::jsonb,
  stripe_customer_id  text,
  plan_activated_at   timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cvs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  type       text not null check (type in ('cv_maker','cv_upgrade','cover_letter')),
  content    text not null check (char_length(content) between 10 and 50000),
  ats_score  integer default 0,
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  plan       text not null,
  payment_id text not null,
  amount_sar integer not null,
  status     text not null,
  created_at timestamptz not null default now()
);

create table if not exists events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete set null,
  event      text not null,
  meta       jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ── Indexes ──
create index if not exists cvs_user_id_idx    on cvs(user_id);
create index if not exists cvs_created_idx    on cvs(created_at desc);
create index if not exists events_user_idx    on events(user_id);
create index if not exists events_created_idx on events(created_at desc);

-- ── RLS ──
alter table profiles     enable row level security;
alter table cvs          enable row level security;
alter table transactions enable row level security;
alter table events       enable row level security;

-- profiles
drop policy if exists "profiles_select_own" on profiles;
create policy "profiles_select_own" on profiles for select using (auth.uid() = id);
drop policy if exists "profiles_update_own" on profiles;
create policy "profiles_update_own" on profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- cvs
drop policy if exists "cvs_select_own" on cvs;
create policy "cvs_select_own" on cvs for select using (auth.uid() = user_id);
drop policy if exists "cvs_insert_own" on cvs;
create policy "cvs_insert_own" on cvs for insert with check (auth.uid() = user_id);
drop policy if exists "cvs_delete_own" on cvs;
create policy "cvs_delete_own" on cvs for delete using (auth.uid() = user_id);

-- transactions
drop policy if exists "transactions_select_own" on transactions;
create policy "transactions_select_own" on transactions for select using (auth.uid() = user_id);

-- ── Auto-create profile on signup ──
create or replace function handle_new_user() returns trigger as $$
begin
  insert into profiles (id, name, lang)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
    coalesce(new.raw_user_meta_data->>'lang', 'en')
  ) on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
