create table if not exists public.managed_exams (
  id text primary key,
  exam jsonb not null,
  questions jsonb not null,
  status text not null check (status in ('draft', 'review', 'published', 'unpublished')),
  updated_at timestamptz not null default now()
);

alter table public.managed_exams enable row level security;

create policy "Candidates can read published managed exams"
  on public.managed_exams for select
  using (status = 'published');

create policy "Admins can manage managed exams"
  on public.managed_exams for all
  using (public.is_admin())
  with check (public.is_admin());
