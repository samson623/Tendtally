-- TendTally beta schema.
-- Apply this file as a named Supabase migration after the beta project is created.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_length check (char_length(full_name) <= 80)
);

create table if not exists public.care_circles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint care_circles_name_length check (char_length(name) between 1 and 80)
);

create table if not exists public.circle_members (
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null,
  joined_at timestamptz not null default now(),
  primary key (circle_id, user_id),
  constraint circle_members_role check (role in ('owner', 'contributor', 'viewer'))
);

create table if not exists public.care_recipients (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  display_name text not null,
  relationship text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint care_recipients_name_length check (char_length(display_name) between 1 and 80),
  constraint care_recipients_relationship_length check (relationship is null or char_length(relationship) <= 80)
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  recipient_id uuid references public.care_recipients(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  activity_type text not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_minutes integer,
  miles numeric(8, 2),
  odometer_start numeric(10, 1),
  odometer_end numeric(10, 1),
  notes text,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint activities_type_length check (char_length(activity_type) between 1 and 80),
  constraint activities_duration_valid check (duration_minutes is null or duration_minutes between 1 and 1440),
  constraint activities_miles_valid check (miles is null or miles between 0 and 5000),
  constraint activities_odometer_pair check (
    (odometer_start is null and odometer_end is null)
    or (
      odometer_start is not null
      and odometer_end is not null
      and odometer_start >= 0
      and odometer_end >= odometer_start
    )
  ),
  constraint activities_notes_length check (notes is null or char_length(notes) <= 1000),
  constraint activities_source check (source in ('manual', 'timer', 'voice'))
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  recipient_id uuid references public.care_recipients(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  merchant text not null,
  expense_date date not null default current_date,
  amount numeric(12, 2) not null,
  category text not null,
  paid_by uuid references public.profiles(id) on delete set null,
  receipt_path text,
  notes text,
  status text not null default 'unreimbursed',
  reimbursed_amount numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_merchant_length check (char_length(merchant) between 1 and 80),
  constraint expenses_amount_valid check (amount >= 0 and amount < 1000000),
  constraint expenses_category_length check (char_length(category) between 1 and 60),
  constraint expenses_receipt_path_length check (receipt_path is null or char_length(receipt_path) <= 500),
  constraint expenses_notes_length check (notes is null or char_length(notes) <= 1000),
  constraint expenses_status check (status in ('unreimbursed', 'partially_reimbursed', 'settled')),
  constraint expenses_reimbursement_valid check (
    reimbursed_amount >= 0
    and reimbursed_amount <= amount
    and (
      (status = 'unreimbursed' and reimbursed_amount = 0)
      or (status = 'partially_reimbursed' and reimbursed_amount > 0 and reimbursed_amount < amount)
      or (status = 'settled' and reimbursed_amount = amount)
    )
  )
);

create table if not exists public.contributions (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  contributor_id uuid references public.profiles(id) on delete set null,
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  amount numeric(12, 2) not null,
  contribution_date date not null default current_date,
  note text,
  created_at timestamptz not null default now(),
  constraint contributions_amount_valid check (amount > 0 and amount < 1000000),
  constraint contributions_note_length check (note is null or char_length(note) <= 500)
);

create table if not exists public.help_requests (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  task text not null,
  requested_for timestamptz,
  details text,
  status text not null default 'open',
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint help_requests_task_length check (char_length(task) between 1 and 120),
  constraint help_requests_details_length check (details is null or char_length(details) <= 1000),
  constraint help_requests_status check (status in ('open', 'accepted', 'completed', 'cancelled'))
);

create table if not exists public.circle_invitations (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.care_circles(id) on delete cascade,
  email text not null,
  role text not null,
  invited_by uuid not null references public.profiles(id) on delete restrict,
  token_hash text not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint circle_invitations_email_length check (char_length(email) between 3 and 254),
  constraint circle_invitations_role check (role in ('contributor', 'viewer')),
  constraint circle_invitations_token_length check (char_length(token_hash) = 64)
);

create index if not exists circle_members_user_id_idx on public.circle_members(user_id);
create index if not exists care_circles_owner_id_idx on public.care_circles(owner_id);
create index if not exists care_recipients_circle_id_idx on public.care_recipients(circle_id);
create index if not exists care_recipients_created_by_idx on public.care_recipients(created_by);
create index if not exists activities_circle_started_idx on public.activities(circle_id, started_at desc);
create index if not exists activities_recipient_id_idx on public.activities(recipient_id);
create index if not exists activities_created_by_idx on public.activities(created_by);
create index if not exists expenses_circle_date_idx on public.expenses(circle_id, expense_date desc);
create index if not exists expenses_recipient_id_idx on public.expenses(recipient_id);
create index if not exists expenses_created_by_idx on public.expenses(created_by);
create index if not exists expenses_paid_by_idx on public.expenses(paid_by);
create index if not exists contributions_circle_date_idx on public.contributions(circle_id, contribution_date desc);
create index if not exists contributions_contributor_id_idx on public.contributions(contributor_id);
create index if not exists contributions_recorded_by_idx on public.contributions(recorded_by);
create index if not exists help_requests_circle_status_idx on public.help_requests(circle_id, status);
create index if not exists help_requests_created_by_idx on public.help_requests(created_by);
create index if not exists help_requests_accepted_by_idx on public.help_requests(accepted_by);
create index if not exists circle_invitations_invited_by_idx on public.circle_invitations(invited_by);
create unique index if not exists pending_circle_invitation_idx
  on public.circle_invitations(circle_id, lower(email))
  where accepted_at is null;

create or replace function private.is_circle_member(target_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.circle_members
      where circle_id = target_circle_id
        and user_id = (select auth.uid())
    );
$$;

create or replace function private.can_contribute(target_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.circle_members
      where circle_id = target_circle_id
        and user_id = (select auth.uid())
        and role in ('owner', 'contributor')
    );
$$;

create or replace function private.user_is_circle_member(
  target_circle_id uuid,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.circle_members
    where circle_id = target_circle_id
      and user_id = target_user_id
  );
$$;

create or replace function private.owns_circle(target_circle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.care_circles
      where id = target_circle_id
        and owner_id = (select auth.uid())
    );
$$;

revoke all on function private.is_circle_member(uuid) from public;
revoke all on function private.can_contribute(uuid) from public;
revoke all on function private.user_is_circle_member(uuid, uuid) from public;
revoke all on function private.owns_circle(uuid) from public;
revoke all on function private.is_circle_member(uuid) from anon;
revoke all on function private.can_contribute(uuid) from anon;
revoke all on function private.user_is_circle_member(uuid, uuid) from anon;
revoke all on function private.owns_circle(uuid) from anon;
grant execute on function private.is_circle_member(uuid) to authenticated;
grant execute on function private.can_contribute(uuid) to authenticated;
grant execute on function private.user_is_circle_member(uuid, uuid) to authenticated;
grant execute on function private.owns_circle(uuid) to authenticated;

create or replace function private.shares_circle_with_user(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.circle_members mine
      join public.circle_members theirs
        on theirs.circle_id = mine.circle_id
      where mine.user_id = (select auth.uid())
        and theirs.user_id = target_user_id
    );
$$;

revoke all on function private.shares_circle_with_user(uuid) from public;
revoke all on function private.shares_circle_with_user(uuid) from anon;
grant execute on function private.shares_circle_with_user(uuid) to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure private.handle_new_user();

revoke all on function private.handle_new_user() from public;
revoke all on function private.handle_new_user() from anon;
revoke all on function private.handle_new_user() from authenticated;
revoke all on function private.handle_new_user() from service_role;

create or replace function private.add_circle_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or new.owner_id <> (select auth.uid()) then
    raise exception 'A care circle must be created by its owner';
  end if;
  insert into public.circle_members (circle_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

drop trigger if exists on_care_circle_created on public.care_circles;
create trigger on_care_circle_created
  after insert on public.care_circles
  for each row execute procedure private.add_circle_owner();

revoke all on function private.add_circle_owner() from public;
revoke all on function private.add_circle_owner() from anon;
revoke all on function private.add_circle_owner() from authenticated;
revoke all on function private.add_circle_owner() from service_role;

create or replace function private.preserve_record_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.circle_id <> old.circle_id then
    raise exception 'circle_id cannot be changed';
  end if;

  if tg_table_name = 'activities' and new.created_by <> old.created_by then
    raise exception 'created_by cannot be changed';
  elsif tg_table_name = 'expenses' and new.created_by <> old.created_by then
    raise exception 'created_by cannot be changed';
  elsif tg_table_name = 'contributions' and new.recorded_by <> old.recorded_by then
    raise exception 'recorded_by cannot be changed';
  elsif tg_table_name = 'help_requests' and new.created_by <> old.created_by then
    raise exception 'created_by cannot be changed';
  end if;

  return new;
end;
$$;

drop trigger if exists preserve_activities_identity on public.activities;
create trigger preserve_activities_identity
  before update on public.activities
  for each row execute procedure private.preserve_record_identity();

drop trigger if exists preserve_expenses_identity on public.expenses;
create trigger preserve_expenses_identity
  before update on public.expenses
  for each row execute procedure private.preserve_record_identity();

drop trigger if exists preserve_contributions_identity on public.contributions;
create trigger preserve_contributions_identity
  before update on public.contributions
  for each row execute procedure private.preserve_record_identity();

drop trigger if exists preserve_help_requests_identity on public.help_requests;
create trigger preserve_help_requests_identity
  before update on public.help_requests
  for each row execute procedure private.preserve_record_identity();

revoke all on function private.preserve_record_identity() from public;
revoke all on function private.preserve_record_identity() from anon;
revoke all on function private.preserve_record_identity() from authenticated;
revoke all on function private.preserve_record_identity() from service_role;

create or replace function public.accept_circle_invitation(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.circle_invitations%rowtype;
  signed_in_email text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before accepting an invitation';
  end if;

  if invite_token is null or char_length(invite_token) < 32 then
    raise exception 'Invalid invitation';
  end if;

  select *
  into invitation
  from public.circle_invitations
  where token_hash = encode(extensions.digest(invite_token, 'sha256'), 'hex')
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'This invitation is invalid or has expired';
  end if;

  signed_in_email := lower(coalesce((select auth.jwt()) ->> 'email', ''));
  if signed_in_email = '' or signed_in_email <> lower(invitation.email) then
    raise exception 'Sign in with the email address that was invited';
  end if;

  insert into public.circle_members (circle_id, user_id, role)
  values (invitation.circle_id, (select auth.uid()), invitation.role)
  on conflict (circle_id, user_id) do nothing;

  update public.circle_invitations
  set accepted_at = now()
  where id = invitation.id;

  return invitation.circle_id;
end;
$$;

revoke all on function public.accept_circle_invitation(text) from public;
revoke all on function public.accept_circle_invitation(text) from anon;
grant execute on function public.accept_circle_invitation(text) to authenticated;

create or replace function public.service_delete_account_data(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if target_user_id is null then
    raise exception 'A user ID is required';
  end if;

  -- The delete-account Edge Function removes private Storage objects first.
  -- Owned circles are then deleted as a unit so dependent records cascade.
  delete from public.care_circles
  where owner_id = target_user_id;

  -- Remove records the user authored inside circles owned by other people.
  delete from public.circle_invitations where invited_by = target_user_id;
  delete from public.activities where created_by = target_user_id;
  delete from public.expenses where created_by = target_user_id;
  delete from public.contributions where recorded_by = target_user_id;
  delete from public.help_requests where created_by = target_user_id;
  delete from public.care_recipients where created_by = target_user_id;
end;
$$;

revoke all on function public.service_delete_account_data(uuid) from public;
revoke all on function public.service_delete_account_data(uuid) from anon;
revoke all on function public.service_delete_account_data(uuid) from authenticated;
revoke all on function public.service_delete_account_data(uuid) from service_role;
grant execute on function public.service_delete_account_data(uuid) to service_role;

alter table public.profiles enable row level security;
alter table public.care_circles enable row level security;
alter table public.circle_members enable row level security;
alter table public.care_recipients enable row level security;
alter table public.activities enable row level security;
alter table public.expenses enable row level security;
alter table public.contributions enable row level security;
alter table public.help_requests enable row level security;
alter table public.circle_invitations enable row level security;

create policy "users_select_own_profile"
on public.profiles for select to authenticated
using (
  (select auth.uid()) = id
  or private.shares_circle_with_user(id)
);

create policy "users_update_own_profile"
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "members_select_circles"
on public.care_circles for select to authenticated
using (private.is_circle_member(id));

create policy "users_create_owned_circles"
on public.care_circles for insert to authenticated
with check ((select auth.uid()) = owner_id);

create policy "owners_update_circles"
on public.care_circles for update to authenticated
using (private.owns_circle(id))
with check (private.owns_circle(id) and owner_id = (select auth.uid()));

create policy "owners_delete_circles"
on public.care_circles for delete to authenticated
using (private.owns_circle(id));

create policy "members_select_circle_members"
on public.circle_members for select to authenticated
using (private.is_circle_member(circle_id));

create policy "owners_add_circle_members"
on public.circle_members for insert to authenticated
with check (
  private.owns_circle(circle_id)
  and role in ('contributor', 'viewer')
);

create policy "owners_update_circle_members"
on public.circle_members for update to authenticated
using (
  private.owns_circle(circle_id)
  and role <> 'owner'
)
with check (
  private.owns_circle(circle_id)
  and role in ('contributor', 'viewer')
);

create policy "owners_remove_circle_members"
on public.circle_members for delete to authenticated
using (private.owns_circle(circle_id) and role <> 'owner');

create policy "members_select_recipients"
on public.care_recipients for select to authenticated
using (private.is_circle_member(circle_id));

create policy "contributors_insert_recipients"
on public.care_recipients for insert to authenticated
with check (private.can_contribute(circle_id) and created_by = (select auth.uid()));

create policy "contributors_update_recipients"
on public.care_recipients for update to authenticated
using (private.can_contribute(circle_id))
with check (private.can_contribute(circle_id));

create policy "owners_delete_recipients"
on public.care_recipients for delete to authenticated
using (private.owns_circle(circle_id));

create policy "members_select_activities"
on public.activities for select to authenticated
using (private.is_circle_member(circle_id));

create policy "contributors_insert_activities"
on public.activities for insert to authenticated
with check (private.can_contribute(circle_id) and created_by = (select auth.uid()));

create policy "creators_or_owners_update_activities"
on public.activities for update to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id))
with check (
  private.can_contribute(circle_id)
  and (created_by = (select auth.uid()) or private.owns_circle(circle_id))
);

create policy "creators_or_owners_delete_activities"
on public.activities for delete to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id));

create policy "members_select_expenses"
on public.expenses for select to authenticated
using (private.is_circle_member(circle_id));

create policy "contributors_insert_expenses"
on public.expenses for insert to authenticated
with check (
  private.can_contribute(circle_id)
  and created_by = (select auth.uid())
  and (
    paid_by is null
    or private.user_is_circle_member(circle_id, paid_by)
  )
);

create policy "creators_or_owners_update_expenses"
on public.expenses for update to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id))
with check (
  private.can_contribute(circle_id)
  and (created_by = (select auth.uid()) or private.owns_circle(circle_id))
  and (
    paid_by is null
    or private.user_is_circle_member(circle_id, paid_by)
  )
);

create policy "creators_or_owners_delete_expenses"
on public.expenses for delete to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id));

create policy "members_select_contributions"
on public.contributions for select to authenticated
using (private.is_circle_member(circle_id));

create policy "contributors_insert_contributions"
on public.contributions for insert to authenticated
with check (
  private.can_contribute(circle_id)
  and recorded_by = (select auth.uid())
  and (
    contributor_id is null
    or private.user_is_circle_member(circle_id, contributor_id)
  )
);

create policy "recorders_or_owners_update_contributions"
on public.contributions for update to authenticated
using (recorded_by = (select auth.uid()) or private.owns_circle(circle_id))
with check (
  (recorded_by = (select auth.uid()) or private.owns_circle(circle_id))
  and (
    contributor_id is null
    or private.user_is_circle_member(circle_id, contributor_id)
  )
);

create policy "recorders_or_owners_delete_contributions"
on public.contributions for delete to authenticated
using (recorded_by = (select auth.uid()) or private.owns_circle(circle_id));

create policy "members_select_help_requests"
on public.help_requests for select to authenticated
using (private.is_circle_member(circle_id));

create policy "contributors_insert_help_requests"
on public.help_requests for insert to authenticated
with check (private.can_contribute(circle_id) and created_by = (select auth.uid()));

create policy "creators_or_owners_update_help_requests"
on public.help_requests for update to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id))
with check (created_by = (select auth.uid()) or private.owns_circle(circle_id));

create policy "creators_or_owners_delete_help_requests"
on public.help_requests for delete to authenticated
using (created_by = (select auth.uid()) or private.owns_circle(circle_id));

create policy "members_select_invitations"
on public.circle_invitations for select to authenticated
using (private.is_circle_member(circle_id));

create policy "owners_insert_invitations"
on public.circle_invitations for insert to authenticated
with check (private.owns_circle(circle_id) and invited_by = (select auth.uid()));

create policy "owners_update_invitations"
on public.circle_invitations for update to authenticated
using (private.owns_circle(circle_id))
with check (private.owns_circle(circle_id));

create policy "owners_delete_invitations"
on public.circle_invitations for delete to authenticated
using (private.owns_circle(circle_id));

revoke all on public.profiles from anon;
revoke all on public.care_circles from anon;
revoke all on public.circle_members from anon;
revoke all on public.care_recipients from anon;
revoke all on public.activities from anon;
revoke all on public.expenses from anon;
revoke all on public.contributions from anon;
revoke all on public.help_requests from anon;
revoke all on public.circle_invitations from anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.care_circles to authenticated;
grant select, insert, update, delete on public.circle_members to authenticated;
grant select, insert, update, delete on public.care_recipients to authenticated;
grant select, insert, update, delete on public.activities to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.contributions to authenticated;
grant select, insert, update, delete on public.help_requests to authenticated;
grant select, insert, update, delete on public.circle_invitations to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "members_select_receipts"
on storage.objects for select to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
  and private.is_circle_member(((storage.foldername(name))[2])::uuid)
);

create policy "users_insert_receipts"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
  and private.can_contribute(((storage.foldername(name))[2])::uuid)
);

create policy "owners_update_receipts"
on storage.objects for update to authenticated
using (
  bucket_id = 'receipts'
  and owner_id = (select auth.uid())::text
)
with check (
  bucket_id = 'receipts'
  and owner_id = (select auth.uid())::text
);

create policy "owners_delete_receipts"
on storage.objects for delete to authenticated
using (
  bucket_id = 'receipts'
  and owner_id = (select auth.uid())::text
);
