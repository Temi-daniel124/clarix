-- Clarix, BUILD-PLAN 3.1 (D034, D052): an institution is optional, and the member ID belongs to
-- the cooperative.
--
-- R1 attached every account to "the oldest organisation" at signup and kept one employee ID per
-- person, validated by that organisation's pattern. Clarix now serves any cooperative (D034):
--
--   1. `organizations` keeps its table name and is the institution (D052). A cooperative may have
--      none, and only the Super Admin may change which one it belongs to.
--   2. Each cooperative sets its member ID's label, optional pattern and whether it is required.
--      Cooperatives in an institution start with that institution's label and pattern, so FMC's
--      five keep "IPPIS number", six digits, required.
--   3. `cooperative_memberships.member_number` holds the cooperative's ID for the person, unique
--      within the cooperative, backfilled from `users.employee_id`. `set_member_number()` is the
--      one way to change it. The roster link matches on it.
--   4. A new account is attached to no institution. `users.organization_id` and
--      `users.employee_id` stay, nullable and deprecated, until nothing reads them (D052).
--
-- Applies at merge: it changes `handle_new_auth_user`, which `main` relies on.

-- ---------------------------------------------------------------------------
-- 1. Institutions
-- ---------------------------------------------------------------------------

comment on table public.organizations is
  'An institution (shown as "Institution"): a hospital, university, ministry or company whose cooperatives share a default repayment policy (D034). Optional for a cooperative. Keeps its R1 table name (D052).';

alter table public.cooperatives alter column organization_id drop not null;

comment on column public.cooperatives.organization_id is
  'The institution this cooperative belongs to, or null for a community, market, transport or professional cooperative (D034). Only the Super Admin changes it.';

-- Names stay unique among cooperatives with no institution too (the R1 constraint is per
-- institution, and a null never collides with another null).
create unique index cooperatives_name_unique_without_institution
  on public.cooperatives (name)
  where organization_id is null;

-- The D009 ceiling only applies where there is an institution to set it.
create or replace function public.enforce_reservation_expiry_ceiling()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  org_default integer;
begin
  if new.reservation_expiry_days_override is null or new.organization_id is null then
    return new;
  end if;

  select o.reservation_expiry_days_default
    into org_default
    from public.organizations o
   where o.id = new.organization_id;

  if new.reservation_expiry_days_override > org_default then
    raise exception
      'reservation_expiry_days_override (%) may only be shorter than the institution default (%)',
      new.reservation_expiry_days_override, org_default
      using errcode = 'check_violation';
  end if;

  return new;
end;
$fn$;

revoke execute on function public.enforce_reservation_expiry_ceiling() from public, anon, authenticated;

-- A cooperative admin may edit their cooperative, but leaving or joining an institution changes
-- whose repayment cap applies (D035: an institution's cap can only lower a cooperative's), so
-- that one column is the Super Admin's. Calls with no signed-in user (migrations, the service
-- role) pass.
create or replace function public.guard_cooperative_institution()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if new.organization_id is distinct from old.organization_id
     and auth.uid() is not null
     and not public.is_platform_admin() then
    raise exception 'Only the platform administrator can change a cooperative''s institution'
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.guard_cooperative_institution() from public, anon, authenticated;

create trigger cooperatives_guard_institution
  before update of organization_id on public.cooperatives
  for each row execute function public.guard_cooperative_institution();

-- ---------------------------------------------------------------------------
-- 2. The member ID, set per cooperative
-- ---------------------------------------------------------------------------

alter table public.cooperatives
  add column member_id_label text not null default 'Member ID'
    constraint cooperatives_member_id_label_length
      check (length(trim(member_id_label)) between 1 and 40),
  add column member_id_pattern text
    constraint cooperatives_member_id_pattern_length
      check (member_id_pattern is null or length(member_id_pattern) between 1 and 200),
  add column member_id_required boolean not null default false,
  add column short_name text
    constraint cooperatives_short_name_length
      check (short_name is null or length(trim(short_name)) between 1 and 32);

comment on column public.cooperatives.member_id_label is
  'What this cooperative calls its member identifier: "Member ID" by default, or "IPPIS number", "Staff number", "Matric number" (D034).';
comment on column public.cooperatives.member_id_pattern is
  'A regular expression every member ID here must match, or null for any text. Never global (D034).';
comment on column public.cooperatives.member_id_required is
  'Whether a member must give this cooperative their member ID. Off by default.';
comment on column public.cooperatives.short_name is
  'A short name for chips and the cooperative switcher, e.g. "FMC Multipurpose".';

-- A pattern that is not a valid regular expression would reject every ID, so it is refused here.
create or replace function public.validate_member_id_pattern()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if new.member_id_pattern is not null then
    begin
      perform '' ~ new.member_id_pattern;
    exception when invalid_regular_expression then
      raise exception 'That member ID pattern is not a valid regular expression'
        using errcode = 'check_violation';
    end;
  end if;
  return new;
end;
$fn$;

revoke execute on function public.validate_member_id_pattern() from public, anon, authenticated;

create trigger cooperatives_validate_member_id_pattern
  before insert or update of member_id_pattern on public.cooperatives
  for each row execute function public.validate_member_id_pattern();

-- Cooperatives in an institution start with its label and pattern, so nothing changes for FMC's
-- five: "IPPIS number", six digits, and still required, as onboarding requires it today.
update public.cooperatives c
   set member_id_label = o.employee_id_label,
       member_id_pattern = o.employee_id_pattern,
       member_id_required = true
  from public.organizations o
 where o.id = c.organization_id;

-- ---------------------------------------------------------------------------
-- 3. The member's number at each cooperative
-- ---------------------------------------------------------------------------

alter table public.cooperative_memberships
  add column member_number text
    constraint cooperative_memberships_member_number_shape
      check (member_number is null
             or (length(member_number) between 1 and 64 and member_number = trim(member_number)));

comment on column public.cooperative_memberships.member_number is
  'This cooperative''s ID for this person (its member_id_label), stored as text. Unique within the cooperative. Changed only through set_member_number().';

-- Backfill: each person's R1 employee ID, at every cooperative of the institution it was issued
-- under.
update public.cooperative_memberships m
   set member_number = nullif(trim(u.employee_id), '')
  from public.users u, public.cooperatives c
 where u.id = m.user_id
   and c.id = m.cooperative_id
   and u.employee_id is not null
   and c.organization_id = u.organization_id;

create unique index cooperative_memberships_member_number_unique
  on public.cooperative_memberships (cooperative_id, member_number)
  where member_number is not null;

-- New values must match the cooperative's pattern. Rows backfilled above were already validated
-- against the same pattern when they were entered.
create or replace function public.enforce_member_number_pattern()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pattern text;
  v_label text;
begin
  if new.member_number is null then
    return new;
  end if;

  select c.member_id_pattern, c.member_id_label
    into v_pattern, v_label
    from public.cooperatives c
   where c.id = new.cooperative_id;

  if v_pattern is not null and new.member_number !~ v_pattern then
    raise exception 'That does not look like a valid %', v_label
      using errcode = 'check_violation';
  end if;

  return new;
end;
$fn$;

revoke execute on function public.enforce_member_number_pattern() from public, anon, authenticated;

create trigger cooperative_memberships_member_number_pattern
  before insert or update of member_number on public.cooperative_memberships
  for each row execute function public.enforce_member_number_pattern();

-- The one way to set or change a member number: the member themself, or staff who may import
-- members there (admins always may). Staff changes are audited. Clearing a required ID is refused.
create or replace function public.set_member_number(
  target_membership_id uuid,
  new_member_number text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  caller uuid := auth.uid();
  v_user uuid;
  v_cooperative uuid;
  v_old text;
  v_required boolean;
  v_label text;
  v_value text := nullif(trim(coalesce(new_member_number, '')), '');
begin
  if caller is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select m.user_id, m.cooperative_id, m.member_number, c.member_id_required, c.member_id_label
    into v_user, v_cooperative, v_old, v_required, v_label
    from public.cooperative_memberships m
    join public.cooperatives c on c.id = m.cooperative_id
   where m.id = target_membership_id;

  if v_user is null then
    raise exception 'No such membership' using errcode = '42501';
  end if;

  if v_user <> caller and not public.staff_has_permission(v_cooperative, 'can_import_members') then
    raise exception 'Only the member or this cooperative''s staff may change this %', v_label
      using errcode = '42501';
  end if;

  if v_value is null and v_required then
    raise exception 'This cooperative needs your %', v_label using errcode = '22023';
  end if;

  if v_value is not distinct from v_old then
    return v_old;
  end if;

  update public.cooperative_memberships
     set member_number = v_value
   where id = target_membership_id;

  if v_user <> caller then
    insert into public.audit_log (actor_user_id, cooperative_id, action, target_table, target_id,
                                  old_value, new_value)
    values (caller, v_cooperative, 'set_member_number', 'cooperative_memberships',
            target_membership_id,
            jsonb_build_object('member_number', v_old),
            jsonb_build_object('member_number', v_value));
  end if;

  return v_value;
end;
$fn$;

comment on function public.set_member_number(uuid, text) is
  'Sets or clears a membership''s member number (D034): the member, or staff with can_import_members at that cooperative. Validated by the cooperative''s pattern and unique within it (23505 on a duplicate). Staff changes are audited.';

revoke execute on function public.set_member_number(uuid, text) from public, anon;
grant execute on function public.set_member_number(uuid, text) to authenticated;

-- The roster link matches on the member number at that cooperative, falling back to the R1
-- employee ID for accounts that have not given one yet. It now also runs when a member adds their
-- number after joining.
create or replace function public.apply_roster_link()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_number text;
  v_entry public.member_roster_entries;
begin
  v_number := new.member_number;

  if v_number is null then
    select u.employee_id into v_number from public.users u where u.id = new.user_id;
  end if;

  if v_number is null then
    return null;
  end if;

  select * into v_entry
    from public.member_roster_entries e
   where e.cooperative_id = new.cooperative_id
     and e.employee_id = v_number
     and e.membership_id is null
   limit 1;

  if not found then
    return null;
  end if;

  update public.member_roster_entries
     set membership_id = new.id, linked_at = now()
   where id = v_entry.id;

  -- The cooperative imported this person, so they are a member rather than an applicant.
  update public.cooperative_memberships
     set status = 'active',
         joined_at = coalesce(joined_at, now())
   where id = new.id
     and status <> 'active';

  -- The imported figure enters as an entry, so the member's statement explains it (migration 013).
  if v_entry.savings_balance > 0 then
    insert into public.savings_transactions (membership_id, type, amount, description)
    values (
      new.id,
      'contribution',
      v_entry.savings_balance,
      'Balance carried over from the cooperative''s own records'
    );
  end if;

  return null;
end;
$fn$;

revoke execute on function public.apply_roster_link() from public, anon, authenticated;

create trigger cooperative_memberships_apply_roster_link_on_number
  after update of member_number on public.cooperative_memberships
  for each row
  when (new.member_number is not null and new.member_number is distinct from old.member_number)
  execute function public.apply_roster_link();

-- ---------------------------------------------------------------------------
-- 4. A new account belongs to no institution
-- ---------------------------------------------------------------------------

alter table public.users alter column organization_id drop not null;

comment on column public.users.organization_id is
  'Deprecated (D052): set for R1 accounts only. A person''s institution comes from the cooperatives they join, never from signup (D034).';
comment on column public.users.employee_id is
  'Deprecated (D052): the R1 employee ID, copied into cooperative_memberships.member_number. Read only as a fallback until nothing reads it.';

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  insert into public.users (id, email, phone, name)
  values (
    new.id,
    new.email,
    new.phone,
    nullif(new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$fn$;

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
