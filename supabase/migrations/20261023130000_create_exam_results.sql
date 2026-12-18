create table if not exists public.exam_results (
  id text primary key,
  auth_user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  user_id text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.exam_results enable row level security;

create policy "Candidates can manage their own exam results"
  on public.exam_results for all
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

create policy "Admins can read exam results"
  on public.exam_results for select
  using (public.is_admin());

create index if not exists exam_results_user_id_created_at_idx
  on public.exam_results (user_id, created_at desc);
