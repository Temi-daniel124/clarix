-- Clarix, BUILD-PLAN 3.1 (D035): each cooperative's repayment policy, and the limit computed from
-- the most conservative one.
--
-- R1 had one platform-wide policy on the organisation: income basis and percentage (D007). D035
-- moves it to the cooperative, with an institution default that can only be lowered:
--
--   * `repayment_policies` holds one row per institution and, where a cooperative sets its own,
--     one per cooperative. A cooperative row may not exceed its institution's percentage.
--   * `effective_repayment_policy(cooperative)` is the cooperative's row, else its institution's,
--     else Clarix's default (gross pay, 33.3%), and never above the institution's percentage.
--   * `member_cap(user)` is the lowest limit across the member's active cooperatives (D035 point
--     4). `capacity_core` and `submit_loan_application` use it instead of the organisation join.
--
-- Nothing changes for FMC's five cooperatives: each institution's row is copied from its
-- organisation's current basis and percentage, FMC's cooperatives get no row of their own, so
-- they inherit it, and the organisation's two columns stay in step with it (the Super Admin's
-- policy screen still edits them until Phase 6 moves it). pgTAP suite 018 pins this.
--
-- Applies at merge, after 20261204090000: it replaces `capacity_core` and
-- `submit_loan_application`, which `main` relies on.

-- ---------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------

create type public.income_basis as enum ('gross', 'net', 'average_inflow');
create type public.repayment_policy_scope as enum ('institution', 'cooperative');

create table public.repayment_policies (
  id uuid primary key default gen_random_uuid(),
  scope public.repayment_policy_scope not null,
  institution_id uuid references public.organizations (id) on delete cascade,
  cooperative_id uuid references public.cooperatives (id) on delete cascade,

  -- Which income the percentage applies to (D035 point 3). 'average_inflow' is the bank-statement
  -- figure, which arrives in BUILD-PLAN 7.1; until then nobody has one, so it reads as no limit.
  income_basis public.income_basis not null default 'gross',
  max_percentage numeric(5, 2) not null default 33.30
    constraint repayment_policies_percentage_range
      check (max_percentage >= 1 and max_percentage <= 100),
  allow_declared_income boolean not null default false,
  evidence_max_age_months integer not null default 12
    constraint repayment_policies_evidence_age_range
      check (evidence_max_age_months between 1 and 60),
  sanity_band_max numeric(14, 2)
    constraint repayment_policies_sanity_band_positive
      check (sanity_band_max is null or sanity_band_max > 0),

  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint repayment_policies_scope_shape check (
    (scope = 'institution' and institution_id is not null and cooperative_id is null)
    or (scope = 'cooperative' and cooperative_id is not null and institution_id is null)
  ),
  constraint repayment_policies_one_per_institution unique (institution_id),
  constraint repayment_policies_one_per_cooperative unique (cooperative_id)
);

comment on table public.repayment_policies is
  'Repayment policy per institution (the default) and per cooperative (its own, never above the institution''s percentage). D035.';

alter table public.repayment_policies enable row level security;

revoke all on public.repayment_policies from anon;
grant select, insert, update, delete on public.repayment_policies to authenticated;

-- A policy is not private: a member is told which rule sets their limit.
create policy repayment_policies_select_authenticated
  on public.repayment_policies for select to authenticated
  using (true);

create policy repayment_policies_write_platform_admin
  on public.repayment_policies for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy repayment_policies_write_own_cooperative
  on public.repayment_policies for all to authenticated
  using (scope = 'cooperative' and public.is_active_cooperative_admin(cooperative_id))
  with check (scope = 'cooperative' and public.is_active_cooperative_admin(cooperative_id));

-- A cooperative's percentage may be lower than its institution's, never higher (D035 point 3).
create or replace function public.enforce_repayment_policy_ceiling()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_ceiling numeric;
begin
  new.updated_at := now();

  if new.scope <> 'cooperative' then
    return new;
  end if;

  select ip.max_percentage
    into v_ceiling
    from public.cooperatives c
    join public.repayment_policies ip on ip.institution_id = c.organization_id
   where c.id = new.cooperative_id;

  if v_ceiling is not null and new.max_percentage > v_ceiling then
    raise exception 'A cooperative''s repayment cap (% percent) can be at most its institution''s (% percent)',
      new.max_percentage, v_ceiling
      using errcode = 'check_violation';
  end if;

  return new;
end;
$fn$;

revoke execute on function public.enforce_repayment_policy_ceiling() from public, anon, authenticated;

create trigger repayment_policies_ceiling
  before insert or update on public.repayment_policies
  for each row execute function public.enforce_repayment_policy_ceiling();

-- ---------------------------------------------------------------------------
-- 2. Each institution's row, from its current policy, and kept in step with it
-- ---------------------------------------------------------------------------

insert into public.repayment_policies (scope, institution_id, income_basis, max_percentage)
select 'institution', o.id, o.deduction_basis::text::public.income_basis, o.deduction_max_percentage
  from public.organizations o;

-- The Super Admin's policy screen edits organizations.deduction_basis and
-- deduction_max_percentage until BUILD-PLAN 6.x moves it onto this table; this keeps the
-- institution row the same as what that screen shows.
create or replace function public.sync_institution_repayment_policy()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  insert into public.repayment_policies (scope, institution_id, income_basis, max_percentage, updated_by)
  values ('institution', new.id, new.deduction_basis::text::public.income_basis,
          new.deduction_max_percentage, auth.uid())
  on conflict (institution_id) do update
     set income_basis = excluded.income_basis,
         max_percentage = excluded.max_percentage,
         updated_by = excluded.updated_by;
  return new;
end;
$fn$;

revoke execute on function public.sync_institution_repayment_policy() from public, anon, authenticated;

create trigger organizations_sync_repayment_policy
  after insert or update of deduction_basis, deduction_max_percentage on public.organizations
  for each row execute function public.sync_institution_repayment_policy();

-- ---------------------------------------------------------------------------
-- 3. The policy that applies at one cooperative
-- ---------------------------------------------------------------------------

create or replace function public.effective_repayment_policy(target_cooperative_id uuid)
returns table (
  income_basis public.income_basis,
  max_percentage numeric,
  allow_declared_income boolean,
  evidence_max_age_months integer,
  source text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select
    coalesce(cp.income_basis, ip.income_basis, 'gross'::public.income_basis),
    least(coalesce(cp.max_percentage, ip.max_percentage, 33.30), coalesce(ip.max_percentage, 100)),
    coalesce(cp.allow_declared_income, ip.allow_declared_income, false),
    coalesce(cp.evidence_max_age_months, ip.evidence_max_age_months, 12),
    case
      when cp.id is not null then 'cooperative'
      when ip.id is not null then 'institution'
      else 'default'
    end
  from public.cooperatives c
  left join public.repayment_policies cp on cp.cooperative_id = c.id
  left join public.repayment_policies ip on ip.institution_id = c.organization_id
  where c.id = target_cooperative_id;
$fn$;

comment on function public.effective_repayment_policy(uuid) is
  'The repayment policy that applies at a cooperative: its own, else its institution''s, else gross pay at 33.3%, and never above the institution''s percentage (D035).';

revoke execute on function public.effective_repayment_policy(uuid) from public, anon;
grant execute on function public.effective_repayment_policy(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. One limit per member: the lowest across their cooperatives
-- ---------------------------------------------------------------------------

create or replace function public.member_cap(target_user uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_gross numeric;
  v_net numeric;
  v_cap numeric;
begin
  select u.salary_gross, u.salary_net
    into v_gross, v_net
    from public.users u
   where u.id = target_user;

  -- D035 point 4: computed once per member, with the most conservative policy among the
  -- cooperatives they are an active member of. An income the policy's basis has no figure for
  -- counts as nothing, so a missing figure never raises a limit.
  select min(
           round(
             coalesce(greatest(
               case p.income_basis when 'gross' then v_gross when 'net' then v_net end, 0), 0)
             * p.max_percentage / 100,
             2)
         )
    into v_cap
    from public.cooperative_memberships m
    cross join lateral public.effective_repayment_policy(m.cooperative_id) p
   where m.user_id = target_user
     and m.status = 'active';

  -- Not an active member anywhere yet: an R1 account keeps its institution's policy, so its home
  -- shows the same figure it did before (D052). A new account has no institution, so no limit.
  if v_cap is null then
    select round(
             coalesce(greatest(
               case ip.income_basis when 'gross' then v_gross when 'net' then v_net end, 0), 0)
             * ip.max_percentage / 100,
             2)
      into v_cap
      from public.users u
      join public.repayment_policies ip on ip.institution_id = u.organization_id
     where u.id = target_user;
  end if;

  return coalesce(v_cap, 0);
end;
$fn$;

comment on function public.member_cap(uuid) is
  'A member''s monthly repayment limit: the lowest of (income on the policy''s basis x its percentage) across their active cooperatives (D035). Zero means "Not assessed yet". Takes a user id and checks nothing, so only the SECURITY DEFINER wrappers reach it.';

revoke execute on function public.member_cap(uuid) from public, anon, authenticated;

-- capacity_core: as migration 20260912130958, with the cap from member_cap().
create or replace function public.capacity_core(
  target_user uuid,
  proposed_monthly_repayment numeric default 0
)
returns table (
  cap numeric,
  committed numeric,
  available numeric,
  proposed numeric,
  eligible boolean,
  shortfall numeric,
  headroom numeric
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cap numeric;
  v_committed numeric;
  v_available numeric;
  v_proposed numeric := round(greatest(coalesce(proposed_monthly_repayment, 0), 0), 2);
begin
  if target_user is null then
    raise exception 'No user to compute capacity for' using errcode = '22023';
  end if;

  v_cap := public.member_cap(target_user);

  select coalesce(sum(l.monthly_repayment), 0)
    into v_committed
    from public.loans l
    join public.cooperative_memberships m on m.id = l.membership_id
   where m.user_id = target_user
     and (
       l.status = 'active'
       or (l.status = 'reserved' and l.reservation_expires_at > now())
     );

  v_available := round(greatest(v_cap - v_committed, 0), 2);

  return query
  select
    v_cap,
    round(v_committed, 2),
    v_available,
    v_proposed,
    v_proposed <= v_available,
    case when v_proposed > v_available then round(v_proposed - v_available, 2) else 0::numeric end,
    case when v_proposed <= v_available then round(v_available - v_proposed, 2) else 0::numeric end;
end;
$fn$;

revoke execute on function public.capacity_core(uuid, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. submit_loan_application: as migration 20261122120100, with the cap from member_cap() and a
--    reservation window that does not need an institution.
-- ---------------------------------------------------------------------------

create or replace function public.submit_loan_application(
  target_membership_id uuid,
  requested_amount numeric,
  tenure_months integer,
  loan_product_id uuid default null
)
returns table (
  eligible boolean,
  loan_id uuid,
  cap numeric,
  committed numeric,
  available numeric,
  monthly_repayment numeric,
  shortfall numeric,
  reservation_expires_at timestamptz,
  savings_required numeric,
  savings_shortfall numeric,
  meets_savings_ratio boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  caller uuid := auth.uid();
  v_cooperative_id uuid;
  v_savings numeric;
  v_cap numeric;
  v_committed numeric;
  v_available numeric;
  v_monthly numeric;
  v_shortfall numeric;
  v_expiry_days integer;
  v_expires timestamptz;
  v_loan_id uuid;
  v_ratio numeric;
  v_max_tenure integer;
  v_required numeric := null;
  v_savings_short numeric := null;
  v_meets boolean := null;
begin
  if caller is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if requested_amount is null or requested_amount <= 0 then
    raise exception 'Requested amount must be greater than zero' using errcode = '22023';
  end if;

  if tenure_months is null or tenure_months < 1 or tenure_months > 120 then
    raise exception 'Tenure must be between 1 and 120 months' using errcode = '22023';
  end if;

  select m.cooperative_id, m.savings_balance
    into v_cooperative_id, v_savings
    from public.cooperative_memberships m
   where m.id = target_membership_id
     and m.user_id = caller
     and m.status = 'active';

  if v_cooperative_id is null then
    raise exception 'No active membership of yours matches that cooperative'
      using errcode = '42501';
  end if;

  if loan_product_id is not null then
    select p.min_savings_ratio, p.max_tenure_months
      into v_ratio, v_max_tenure
      from public.cooperative_loan_products p
     where p.id = loan_product_id
       and p.cooperative_id = v_cooperative_id;

    if v_ratio is null then
      raise exception 'That loan product does not belong to this cooperative'
        using errcode = '22023';
    end if;

    if tenure_months > v_max_tenure then
      raise exception 'That product allows at most % months', v_max_tenure
        using errcode = '22023';
    end if;

    v_required := round(requested_amount * v_ratio, 2);
    v_savings_short := round(greatest(v_required - coalesce(v_savings, 0), 0), 2);
    v_meets := v_savings_short <= 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));

  -- A member with no income on record has a cap of ₦0, which is what "Not assessed yet" means in
  -- arithmetic: every request is above it, so every request lands in pending_review (E06).
  v_cap := public.member_cap(caller);

  -- Only what actually holds capacity. A pending_review loan is deliberately absent (D040, E07).
  select coalesce(sum(l.monthly_repayment), 0)
    into v_committed
    from public.loans l
    join public.cooperative_memberships m on m.id = l.membership_id
   where m.user_id = caller
     and (
       l.status = 'active'
       or (l.status = 'reserved' and l.reservation_expires_at > now())
     );

  v_available := round(greatest(v_cap - v_committed, 0), 2);

  v_monthly := round(requested_amount / tenure_months, 2);

  if v_monthly > v_available then
    -- Above the limit: stored for the cooperative to decide, holding nothing (D040).
    v_shortfall := round(v_monthly - v_available, 2);

    insert into public.loans (
      membership_id, loan_product_id, requested_amount, monthly_repayment, tenure_months,
      status, over_capacity, shortfall_at_submission
    )
    values (
      target_membership_id, loan_product_id, round(requested_amount, 2), v_monthly, tenure_months,
      'pending_review', true, v_shortfall
    )
    returning id into v_loan_id;

    return query select
      false,
      v_loan_id,
      v_cap,
      round(v_committed, 2),
      v_available,
      v_monthly,
      v_shortfall,
      null::timestamptz,
      v_required,
      v_savings_short,
      v_meets;
    return;
  end if;

  -- D009: the cooperative may shorten its institution's window, never lengthen it. With no
  -- institution, the cooperative's own window, else 7 days.
  select coalesce(
           least(coalesce(c.reservation_expiry_days_override, o.reservation_expiry_days_default),
                 o.reservation_expiry_days_default),
           c.reservation_expiry_days_override,
           7)
    into v_expiry_days
    from public.cooperatives c
    left join public.organizations o on o.id = c.organization_id
   where c.id = v_cooperative_id;

  v_expires := now() + make_interval(days => coalesce(v_expiry_days, 7));

  insert into public.loans (
    membership_id, loan_product_id, requested_amount, monthly_repayment, tenure_months,
    status, reserved_at, reservation_expires_at
  )
  values (
    target_membership_id, loan_product_id, round(requested_amount, 2), v_monthly, tenure_months,
    'reserved', now(), v_expires
  )
  returning id into v_loan_id;

  return query select
    true,
    v_loan_id,
    v_cap,
    round(v_committed, 2),
    v_available,
    v_monthly,
    0::numeric,
    v_expires,
    v_required,
    v_savings_short,
    v_meets;
end;
$fn$;

comment on function public.submit_loan_application(uuid, numeric, integer, uuid) is
  'Submits an application inside one locked transaction (D008). Within the member''s limit (the lowest across their cooperatives, D035): stored as reserved, holding capacity until it is decided or lapses. Above it, or with no limit yet: stored as pending_review with over_capacity and the shortfall, holding nothing (D040). Never returns without storing. Also reports the chosen product''s savings ratio; neither check blocks.';

revoke execute on function public.submit_loan_application(uuid, numeric, integer, uuid) from public, anon;
grant execute on function public.submit_loan_application(uuid, numeric, integer, uuid) to authenticated;
