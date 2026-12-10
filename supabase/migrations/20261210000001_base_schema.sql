-- DASOM OS 기본 스키마 (Supabase / PostgreSQL 15+)
-- 재실행 안전: create ... if not exists / create or replace 사용.
-- 실제 데이터(seed)는 넣지 않는다. DEMO 데이터는 브라우저에만 존재한다.

create extension if not exists pgcrypto;

-- ───────────── 허용 계정 ─────────────
-- 클라이언트에서 읽거나 쓸 수 없다. 관리자가 SQL Editor에서 직접 등록한다.
create table if not exists public.allowed_users (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  created_at timestamptz not null default now()
);

-- 토큰에 담긴 이메일 대신 auth.users의 실제 이메일 + 이메일 인증 완료 여부를 본다
-- (가입이 열려 있는 설정 실수가 있어도, 아직 등록되지 않은 허용 이메일을 남이 선점해 쓰지 못하게)
create or replace function public.is_allowed() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1
    from auth.users u
    join public.allowed_users a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

-- ───────────── 공통 트리거 ─────────────
-- INSERT: 소유자·버전·시각은 서버가 결정 (클라이언트 값 무시)
create or replace function public.tg_owned_insert() returns trigger
language plpgsql as $$
begin
  new.owner_id := auth.uid();
  new.version := 1;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

-- UPDATE: 소유자·생성시각 변경 금지, 버전 자동 증가(동시 수정 감지용)
create or replace function public.tg_owned_update() returns trigger
language plpgsql as $$
begin
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.tg_profile_insert() returns trigger
language plpgsql as $$
begin
  new.user_id := auth.uid();
  new.version := 1;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

create or replace function public.tg_profile_update() returns trigger
language plpgsql as $$
begin
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

-- ───────────── 프로필(화면 설정 동기화) ─────────────
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 30),
  preferences jsonb not null default '{}'::jsonb check (pg_column_size(preferences) < 8192),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── 사업체 ─────────────
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  short_name text check (short_name is null or char_length(short_name) <= 20),
  icon text not null default 'building' check (char_length(icon) <= 20),
  color text not null default 'violet' check (char_length(color) <= 20),
  status text not null default 'operating' check (status in ('operating', 'preparing', 'inactive')),
  kind text not null default 'existing' check (kind in ('existing', 'new_corp', 'other')),
  sort_order integer not null default 0,
  external_ax_url text check (external_ax_url is null or (external_ax_url ~* '^https?://' and char_length(external_ax_url) <= 2000)),
  info jsonb not null default '{}'::jsonb check (pg_column_size(info) < 16384),
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  sort_order integer not null default 0,
  note text check (note is null or char_length(note) <= 2000),
  done_on date,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  role text check (role is null or char_length(role) <= 60),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or char_length(email) <= 200),
  memo text check (memo is null or char_length(memo) <= 2000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  url text not null check (url ~* '^https?://' and char_length(url) <= 2000),
  kind text not null default 'other' check (kind in ('ax', 'official', 'other')),
  sort_order integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ───────────── 업무 / 일정 / 메모 ─────────────
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete set null,
  scope text check (scope is null or scope in ('personal', 'common')),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  pinned boolean not null default false,
  converted_task_id uuid,
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete set null,
  scope text check (scope is null or scope in ('personal', 'common')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  memo text check (memo is null or char_length(memo) <= 5000),
  status text not null default 'todo' check (status in ('todo', 'doing', 'waiting', 'done')),
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  due_on date,
  due_time text check (due_time is null or due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  recurrence jsonb check (recurrence is null or (jsonb_typeof(recurrence) = 'object' and pg_column_size(recurrence) < 1024)),
  waiting_on text check (waiting_on is null or char_length(waiting_on) <= 60),
  requested_on date,
  expected_reply_on date,
  next_check_on date,
  waiting_since timestamptz,
  completed_at timestamptz,
  spawned_task_id uuid references public.tasks(id) on delete set null,
  source_note_id uuid references public.notes(id) on delete set null,
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint tasks_done_has_completed check ((status = 'done') = (completed_at is not null))
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete set null,
  scope text check (scope is null or scope in ('personal', 'common')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  date date not null,
  all_day boolean not null default true,
  start_time text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text check (end_time is null or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  location text check (location is null or char_length(location) <= 200),
  memo text check (memo is null or char_length(memo) <= 5000),
  recurrence jsonb check (recurrence is null or (jsonb_typeof(recurrence) = 'object' and pg_column_size(recurrence) < 1024)),
  reminder_minutes integer check (reminder_minutes is null or reminder_minutes between 0 and 10080),
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- 트리거 연결 (재실행 안전)
do $$
declare t text;
begin
  foreach t in array array['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_ins', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.tg_owned_insert()', t || '_ins', t);
    execute format('drop trigger if exists %I on public.%I', t || '_upd', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.tg_owned_update()', t || '_upd', t);
  end loop;
end $$;

drop trigger if exists profiles_ins on public.profiles;
create trigger profiles_ins before insert on public.profiles for each row execute function public.tg_profile_insert();
drop trigger if exists profiles_upd on public.profiles;
create trigger profiles_upd before update on public.profiles for each row execute function public.tg_profile_update();
