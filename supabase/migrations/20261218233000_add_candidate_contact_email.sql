alter table public.candidate_profiles
  add column if not exists contact_email text;
