create table if not exists public.candidate_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  candidate_id text not null unique,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.candidate_profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

create policy "Candidates can read their own profile"
  on public.candidate_profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Admins can manage candidate profiles"
  on public.candidate_profiles for all
  using (public.is_admin())
  with check (public.is_admin());
