create table public.imico_candidate_submissions (
  id uuid primary key,
  candidate_name text not null check (char_length(candidate_name) between 1 and 120),
  report text not null check (octet_length(report) between 1 and 120000),
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array'),
  created_at timestamptz not null default now()
);
create index imico_candidate_submission_recent on public.imico_candidate_submissions (created_at desc, id desc);

create table public.imico_candidate_inbox_setup (
  id boolean primary key default true check (id),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  claimed boolean not null default false
);

create table public.imico_candidate_rate_limits (
  client_hash text not null,
  window_start timestamptz not null,
  attempts integer not null,
  primary key (client_hash, window_start)
);

alter table public.imico_candidate_submissions enable row level security;
alter table public.imico_candidate_inbox_setup enable row level security;
alter table public.imico_candidate_rate_limits enable row level security;
revoke all on public.imico_candidate_submissions, public.imico_candidate_inbox_setup, public.imico_candidate_rate_limits from public, anon, authenticated;
grant select, insert on public.imico_candidate_submissions to service_role;
grant select, update on public.imico_candidate_inbox_setup to service_role;

create function public.imico_candidate_take_slot(client text)
returns boolean language sql set search_path = ''
as $$
  with slot as (
    insert into public.imico_candidate_rate_limits as counters (client_hash, window_start, attempts)
    values (client, pg_catalog.date_bin(interval '10 minutes', now(), timestamptz '2000-01-01 00:00:00+00'), 1)
    on conflict (client_hash, window_start) do update set attempts = counters.attempts + 1
      where counters.attempts < 16
    returning 1
  )
  select exists (select 1 from slot)
$$;
revoke all on function public.imico_candidate_take_slot(text) from public, anon, authenticated;
grant execute on function public.imico_candidate_take_slot(text) to service_role;
grant select, insert, update on public.imico_candidate_rate_limits to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imico-candidate-documents', 'imico-candidate-documents', false, 10485760,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png']);
