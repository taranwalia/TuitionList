alter table public.enquiries
  add column if not exists withheld_from_tutor boolean not null default false,
  add column if not exists spam_score integer not null default 0,
  add column if not exists moderation_reason text;

create table if not exists public.enquiry_blocked_senders (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  reason text not null default 'Flagged by a TuitionList admin',
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enquiry_blocked_senders_normalised_email check (email = lower(trim(email)))
);

drop trigger if exists enquiry_blocked_senders_touch_updated_at on public.enquiry_blocked_senders;
create trigger enquiry_blocked_senders_touch_updated_at
before update on public.enquiry_blocked_senders
for each row execute function public.touch_updated_at();

alter table public.enquiry_blocked_senders enable row level security;

drop policy if exists "Admins manage blocked enquiry senders" on public.enquiry_blocked_senders;
create policy "Admins manage blocked enquiry senders"
on public.enquiry_blocked_senders
for all
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Tutors read own enquiries and admins read all" on public.enquiries;
drop policy if exists "Tutors read delivered enquiries and admins read all" on public.enquiries;
create policy "Tutors read delivered enquiries and admins read all"
on public.enquiries
for select
using (
  (
    withheld_from_tutor = false
    and status <> 'archived'
    and exists (
      select 1
      from public.tutor_profiles tp
      where tp.id = tutor_id
        and tp.user_id = auth.uid()
    )
  )
  or public.is_admin()
);

create index if not exists enquiries_parent_email_created_at_idx
on public.enquiries(lower(parent_email), created_at desc);

create index if not exists enquiries_withheld_from_tutor_idx
on public.enquiries(withheld_from_tutor, created_at desc);

insert into public.enquiry_blocked_senders (email, reason)
values ('joecohen3t0@gmail.com', 'Repeated recruitment and remote AI work pitches sent to multiple tutors')
on conflict (email) do update set
  active = true,
  reason = excluded.reason,
  updated_at = now();

update public.enquiries
set
  status = 'archived',
  withheld_from_tutor = true,
  spam_score = greatest(spam_score, 100),
  moderation_reason = 'Blocked sender: repeated recruitment and remote AI work pitches.'
where lower(parent_email) = 'joecohen3t0@gmail.com';
