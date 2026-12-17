alter table public.exam_results
  add column if not exists exam_id text;

update public.exam_results
set exam_id = result ->> 'examId'
where exam_id is null;

alter table public.exam_results
  alter column exam_id set not null;

create unique index if not exists exam_results_user_exam_once_idx
  on public.exam_results (user_id, exam_id);

create or replace function public.start_exam(p_exam_id text, p_session jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id text;
  v_session jsonb;
begin
  select candidate_id into v_user_id
  from public.candidate_profiles
  where id = auth.uid() and is_active;

  if v_user_id is null then
    raise exception 'Active candidate profile required';
  end if;

  if p_session ->> 'userId' is distinct from v_user_id
    or p_session ->> 'examId' is distinct from p_exam_id then
    raise exception 'Exam session does not match the authenticated candidate';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id || ':' || p_exam_id, 0));

  if exists (
    select 1 from public.exam_results
    where user_id = v_user_id and exam_id = p_exam_id
  ) then
    raise exception 'This exam has already been submitted';
  end if;

  select session into v_session
  from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id
  for update;

  if found then
    return v_session;
  end if;

  insert into public.exam_sessions (user_id, exam_id, session)
  values (v_user_id, p_exam_id, p_session)
  on conflict (user_id, exam_id) do nothing;

  select session into v_session
  from public.exam_sessions
  where user_id = v_user_id and exam_id = p_exam_id;

  return v_session;
end;
$$;

create or replace function public.save_exam_session(p_exam_id text, p_session jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id text;
begin
  select candidate_id into v_user_id
  from public.candidate_profiles
  where id = auth.uid() and is_active;

  if v_user_id is null
    or p_session ->> 'userId' is distinct from v_user_id
    or p_session ->> 'examId' is distinct from p_exam_id then
    raise exception 'Exam session does not match the authenticated candidate';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id || ':' || p_exam_id, 0));

  if exists (
    select 1 from public.exam_results
    where user_id = v_user_id and exam_id = p_exam_id
  ) then
    raise exception 'This exam has already been submitted';
  end if;

  update public.exam_sessions
  set session = p_session, updated_at = now()
  where user_id = v_user_id
    and exam_id = p_exam_id
    and session ->> 'startedAt' = p_session ->> 'startedAt';

  if not found then
    raise exception 'Exam session was not found or is no longer active';
  end if;
end;
$$;

create or replace function public.submit_exam(p_result jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id text;
  v_exam_id text := p_result ->> 'examId';
  v_session jsonb;
begin
  select candidate_id into v_user_id
  from public.candidate_profiles
  where id = auth.uid() and is_active;

  if v_user_id is null or p_result ->> 'userId' is distinct from v_user_id then
    raise exception 'Result does not match the authenticated candidate';
  end if;

  if v_exam_id is null then
    raise exception 'Exam ID is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id || ':' || v_exam_id, 0));

  select session into v_session
  from public.exam_sessions
  where user_id = v_user_id and exam_id = v_exam_id
  for update;

  if not found then
    raise exception 'Active exam session was not found';
  end if;

  if v_session ->> 'startedAt' is distinct from p_result ->> 'startedAt' then
    raise exception 'Result does not match the active exam session';
  end if;

  insert into public.exam_results (id, auth_user_id, user_id, exam_id, result)
  values (p_result ->> 'id', auth.uid(), v_user_id, v_exam_id, p_result);

  delete from public.exam_sessions
  where user_id = v_user_id and exam_id = v_exam_id;
end;
$$;

revoke all on function public.start_exam(text, jsonb) from public, anon;
revoke all on function public.save_exam_session(text, jsonb) from public, anon;
revoke all on function public.submit_exam(jsonb) from public, anon;
grant execute on function public.start_exam(text, jsonb) to authenticated;
grant execute on function public.save_exam_session(text, jsonb) to authenticated;
grant execute on function public.submit_exam(jsonb) to authenticated;
