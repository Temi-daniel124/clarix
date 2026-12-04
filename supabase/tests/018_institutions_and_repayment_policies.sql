-- Clarix pgTAP suite 018, institutions are optional and the limit follows each cooperative's
-- repayment policy (BUILD-PLAN 3.1, D034, D035, D052).
--
-- Runs ONLY on the GitHub Actions hosted runner (DECISIONS.md D015).
--
-- BUILD-PLAN 3.1's acceptance criteria:
--   * a new signup with no cooperative has no institution;
--   * an R1 (FMC) member's limit is identical before and after: member_cap() is compared with the
--     R1 formula (organisation basis x percentage) for every R1-shaped account;
--   * a cooperative with no institution can be created and used end to end: joined, given a
--     member number, and applied to, within and above the limit.
-- Plus: the lowest limit across cooperatives wins, a cooperative cannot exceed its institution's
-- cap or leave its institution, and member numbers are per cooperative (E01-E03, E12).

create extension if not exists pgtap with schema extensions;

begin;

select plan(38);

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

select has_table('public', 'repayment_policies', 'repayment_policies exists');
select has_column('public', 'cooperative_memberships', 'member_number', 'memberships carry a member number');
select has_column('public', 'cooperatives', 'member_id_label', 'cooperatives set their member ID label');
select col_is_null('public', 'cooperatives', 'organization_id', 'a cooperative''s institution is optional');
select col_is_null('public', 'users', 'organization_id', 'a person''s institution is optional');

select results_eq(
  $$ select income_basis::text, max_percentage from public.repayment_policies
      where scope = 'institution' $$,
  $$ select deduction_basis::text, deduction_max_percentage from public.organizations $$,
  'every institution has a policy row copied from its R1 policy'
);

-- ---------------------------------------------------------------------------
-- Fixtures
--   FMC-shaped: an R1 member attached to the institution (250,000 gross, 180,000 net) at two of
--   its cooperatives, and an R1 member with income but no active membership.
--   New world: a cooperative with no institution, its admin, and a new member (200,000 gross).
-- ---------------------------------------------------------------------------

insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                        created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('e0180001-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'r1-member@example.test', 'x', now(), now(), '{}', '{}'),
  ('e0180001-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'r1-unjoined@example.test', 'x', now(), now(), '{}', '{}'),
  ('e0180001-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'market-admin@example.test', 'x', now(), now(), '{}', '{}'),
  ('e0180001-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'trader@example.test', 'x', now(), now(), '{}', '{}'),
  ('e0180001-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'fresh-signup@example.test', 'x', now(), now(), '{}', '{}');

select is(
  (select organization_id from public.users where id = 'e0180001-0000-0000-0000-000000000005'),
  null,
  'a new signup with no cooperative has no institution'
);

-- R1 accounts were attached to the institution at signup; recreate that shape.
update public.users
   set organization_id = (select id from public.organizations limit 1),
       salary_gross = 250000, salary_net = 180000, salary_verified_at = now(),
       employee_id = '180001'
 where id = 'e0180001-0000-0000-0000-000000000001';

update public.users
   set organization_id = (select id from public.organizations limit 1),
       salary_gross = 300000, salary_net = 210000, salary_verified_at = now()
 where id = 'e0180001-0000-0000-0000-000000000002';

update public.users
   set salary_gross = 200000, salary_net = 150000, salary_verified_at = now()
 where id = 'e0180001-0000-0000-0000-000000000004';

insert into public.cooperatives (id, organization_id, name)
select 'c0180001-0000-0000-0000-000000000001', id, 'Institution Coop A' from public.organizations;
insert into public.cooperatives (id, organization_id, name)
select 'c0180001-0000-0000-0000-000000000002', id, 'Institution Coop B' from public.organizations;

-- A market cooperative: no institution at all, created as the Super Admin's screen does.
insert into public.cooperatives (id, organization_id, name, member_id_label, member_id_pattern)
values ('c0180001-0000-0000-0000-000000000003', null, 'Market Traders Cooperative',
        'Stall number', '^[A-Z][0-9]{3}$');

insert into public.cooperative_staff_roles (user_id, cooperative_id, role, status, permissions)
values ('e0180001-0000-0000-0000-000000000003', 'c0180001-0000-0000-0000-000000000003',
        'admin', 'active', '{}'::jsonb);

insert into public.cooperative_memberships (id, user_id, cooperative_id, status, joined_at)
values
  ('b0180001-0000-0000-0000-000000000001', 'e0180001-0000-0000-0000-000000000001',
   'c0180001-0000-0000-0000-000000000001', 'active', now()),
  ('b0180001-0000-0000-0000-000000000002', 'e0180001-0000-0000-0000-000000000001',
   'c0180001-0000-0000-0000-000000000002', 'active', now());

-- ---------------------------------------------------------------------------
-- FMC's limits are identical: member_cap() against the R1 formula, for every R1-shaped account
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int
     from public.users u
     join public.organizations o on o.id = u.organization_id
    where public.member_cap(u.id) <>
          round(coalesce(greatest(case o.deduction_basis when 'gross' then u.salary_gross
                                                        else u.salary_net end, 0), 0)
                * o.deduction_max_percentage / 100, 2)),
  0,
  'every R1 account''s limit equals the R1 formula (snapshot: run on the demo data after merge too)'
);

select is(public.member_cap('e0180001-0000-0000-0000-000000000001'), 83250::numeric,
  'an FMC-shaped member at two institution cooperatives: 33.3% of 250,000 gross');

select is(public.member_cap('e0180001-0000-0000-0000-000000000002'), 99900::numeric,
  'an R1 account with no active membership keeps its institution''s policy');

-- The Super Admin's R1 policy screen still sets the institution's policy.
update public.organizations set deduction_basis = 'net';

select is(public.member_cap('e0180001-0000-0000-0000-000000000001'), 59940::numeric,
  'changing the institution''s R1 policy to net pay moves the institution row with it');

update public.organizations set deduction_basis = 'gross';

-- ---------------------------------------------------------------------------
-- A cooperative's own policy: lower only, and the lowest across cooperatives wins
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.repayment_policies (scope, cooperative_id, income_basis, max_percentage)
     values ('cooperative', 'c0180001-0000-0000-0000-000000000001', 'gross', 40) $$,
  '23514',
  null,
  'a cooperative cannot set a cap above its institution''s'
);

insert into public.repayment_policies (scope, cooperative_id, income_basis, max_percentage)
values ('cooperative', 'c0180001-0000-0000-0000-000000000002', 'gross', 25);

select is(
  (select source from public.effective_repayment_policy('c0180001-0000-0000-0000-000000000002')),
  'cooperative',
  'Coop B now uses its own policy'
);

select is(public.member_cap('e0180001-0000-0000-0000-000000000001'), 62500::numeric,
  'the member''s one limit is the lowest of their cooperatives: 25% of 250,000');

select is(
  (select source from public.effective_repayment_policy('c0180001-0000-0000-0000-000000000003')),
  'default',
  'a cooperative with no institution and no policy of its own uses the default'
);

select results_eq(
  $$ select income_basis::text, max_percentage
       from public.effective_repayment_policy('c0180001-0000-0000-0000-000000000003') $$,
  $$ values ('gross', 33.30::numeric) $$,
  'the default is gross pay at 33.3%'
);

-- ---------------------------------------------------------------------------
-- Only the Super Admin moves a cooperative between institutions
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e0180001-0000-0000-0000-000000000003","role":"authenticated"}', true);

select throws_ok(
  $$ update public.cooperatives
        set organization_id = (select id from public.organizations limit 1)
      where id = 'c0180001-0000-0000-0000-000000000003' $$,
  '42501',
  null,
  'a cooperative admin cannot join their cooperative to an institution'
);

select lives_ok(
  $$ update public.cooperatives set member_id_required = true, short_name = 'Market Traders'
      where id = 'c0180001-0000-0000-0000-000000000003' $$,
  'but can set its member ID rules and short name'
);

select lives_ok(
  $$ insert into public.repayment_policies (scope, cooperative_id, income_basis, max_percentage)
     values ('cooperative', 'c0180001-0000-0000-0000-000000000003', 'gross', 30) $$,
  'and its own repayment policy'
);

select lives_ok(
  $$ update public.repayment_policies set max_percentage = 20
      where cooperative_id = 'c0180001-0000-0000-0000-000000000002' $$,
  'an update of another cooperative''s policy runs'
);

reset role;

-- ...but RLS gave it no row to change.
select is(
  (select max_percentage from public.repayment_policies
    where cooperative_id = 'c0180001-0000-0000-0000-000000000002'),
  25.00::numeric,
  'Coop B''s policy is unchanged'
);

-- ---------------------------------------------------------------------------
-- End to end at the cooperative with no institution
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e0180001-0000-0000-0000-000000000004","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.cooperative_memberships (id, user_id, cooperative_id, status)
     values ('b0180001-0000-0000-0000-000000000004', 'e0180001-0000-0000-0000-000000000004',
             'c0180001-0000-0000-0000-000000000003', 'pending') $$,
  'a new member asks to join the market cooperative'
);

select throws_ok(
  $$ select public.set_member_number('b0180001-0000-0000-0000-000000000004', 'stall 12') $$,
  '23514',
  null,
  'a number that does not match the cooperative''s pattern is refused'
);

select is(
  public.set_member_number('b0180001-0000-0000-0000-000000000004', ' B012 '),
  'B012',
  'the member gives their stall number, trimmed'
);

select throws_ok(
  $$ select public.set_member_number('b0180001-0000-0000-0000-000000000004', '') $$,
  '22023',
  null,
  'a required number cannot be cleared'
);

reset role;

-- The admin accepts them.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e0180001-0000-0000-0000-000000000003","role":"authenticated"}', true);

select lives_ok(
  $$ update public.cooperative_memberships set status = 'active', joined_at = now()
      where id = 'b0180001-0000-0000-0000-000000000004' $$,
  'the cooperative''s admin activates the membership'
);

select lives_ok(
  $$ select public.set_member_number('b0180001-0000-0000-0000-000000000004', 'B013') $$,
  'staff may correct a member number'
);

reset role;

select is(
  (select count(*)::int from public.audit_log
    where action = 'set_member_number' and target_id = 'b0180001-0000-0000-0000-000000000004'),
  1,
  'a staff change of a member number is audited; the member''s own is not'
);

-- The same number at a different cooperative is fine; at the same one it is not.
insert into public.cooperative_memberships (id, user_id, cooperative_id, status, joined_at)
values ('b0180001-0000-0000-0000-000000000005', 'e0180001-0000-0000-0000-000000000002',
        'c0180001-0000-0000-0000-000000000003', 'active', now());

select throws_ok(
  $$ update public.cooperative_memberships set member_number = 'B013'
      where id = 'b0180001-0000-0000-0000-000000000005' $$,
  '23505',
  null,
  'a member number is unique within its cooperative'
);

select lives_ok(
  $$ update public.cooperative_memberships set member_number = 'B013'
      where id = 'b0180001-0000-0000-0000-000000000002' $$,
  'the same number is fine at a different cooperative'
);

delete from public.cooperative_memberships where id = 'b0180001-0000-0000-0000-000000000005';

select is(public.member_cap('e0180001-0000-0000-0000-000000000004'), 60000::numeric,
  'the market member''s limit is 30% of 200,000 gross, from their cooperative''s own policy');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e0180001-0000-0000-0000-000000000004","role":"authenticated"}', true);

create temp table within_result on commit drop as
select * from public.submit_loan_application('b0180001-0000-0000-0000-000000000004', 600000, 12);

select is((select eligible from within_result), true, 'a request within the limit fits');

select is(
  (select status::text from public.loans where id = (select loan_id from within_result)),
  'reserved',
  'and is reserved'
);

select ok(
  (select reservation_expires_at between now() + interval '6 days 23 hours'
                                     and now() + interval '7 days 1 hour'
     from within_result),
  'for the 7-day default window, with no institution to set one'
);

create temp table over_result on commit drop as
select * from public.submit_loan_application('b0180001-0000-0000-0000-000000000004', 120000, 1);

select is(
  (select status::text from public.loans where id = (select loan_id from over_result)),
  'pending_review',
  'a request above what is left is stored for the cooperative to decide (D040)'
);

select is((select available from public.capacity_for_user()), 10000::numeric,
  'the member''s own view: 60,000 limit less the 50,000 reserved');

reset role;

-- ---------------------------------------------------------------------------
-- Roster link by member number
-- ---------------------------------------------------------------------------

insert into public.member_roster_entries (cooperative_id, employee_id, name, savings_balance)
values ('c0180001-0000-0000-0000-000000000003', 'C777', 'Roster Person', 5000);

insert into public.cooperative_memberships (id, user_id, cooperative_id, status)
values ('b0180001-0000-0000-0000-000000000006', 'e0180001-0000-0000-0000-000000000005',
        'c0180001-0000-0000-0000-000000000003', 'pending');

update public.cooperative_memberships set member_number = 'C777'
 where id = 'b0180001-0000-0000-0000-000000000006';

select is(
  (select status::text from public.cooperative_memberships
    where id = 'b0180001-0000-0000-0000-000000000006'),
  'active',
  'adding a member number that is on the cooperative''s roster links and activates the membership'
);

select is(
  (select savings_balance from public.cooperative_memberships
    where id = 'b0180001-0000-0000-0000-000000000006'),
  5000.00::numeric,
  'with the roster''s opening balance'
);

select * from finish();

rollback;
