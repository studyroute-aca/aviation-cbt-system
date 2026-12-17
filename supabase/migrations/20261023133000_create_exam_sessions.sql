create table if not exists public.exam_sessions (
  auth_user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  user_id text not null,
  exam_id text not null,
  session jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, exam_id)
);

alter table public.exam_sessions enable row level security;

create policy "Candidates can manage their own exam sessions"
  on public.exam_sessions for all
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

create policy "Admins can read exam sessions"
  on public.exam_sessions for select
  using (public.is_admin());

create index if not exists exam_sessions_user_id_updated_at_idx
  on public.exam_sessions (user_id, updated_at desc);
