create table if not exists public.exam_result_notification_attempts (
  result_id text primary key references public.exam_results(id) on delete cascade,
  status text not null check (status in ('sending', 'sent', 'failed')),
  updated_at timestamptz not null default now()
);

alter table public.exam_result_notification_attempts enable row level security;
revoke all on public.exam_result_notification_attempts from anon, authenticated;
grant all on public.exam_result_notification_attempts to service_role;
