-- BLOCKED: consent_events has an append-only trigger. Do not run this file again.
-- The prior execution failed at consent_events and the transaction rolled back.
-- Run only in the Supabase SQL Editor for the project used by app.testera.in.
-- This transaction is scoped to synthetic cohort 817263 and aborts if the
-- expected counts or any protected ledger/payment/progress dependencies differ.

begin;

create temporary table cleanup_817263_users on commit drop as
select id
from auth.users
where email like 'testera-loadtest-817263-%@abccorp.org';

create temporary table cleanup_817263_attempts on commit drop as
select id, user_id
from public.attempts_all
where idempotency_key::text like '00000000-0000-4000-8000-817263%';

do $$
begin
  if (select count(*) from cleanup_817263_users) <> 10 then
    raise exception 'Cleanup stopped: expected exactly 10 cohort users.';
  end if;
  if (select count(*) from cleanup_817263_attempts) <> 10 then
    raise exception 'Cleanup stopped: expected exactly 10 cohort attempts.';
  end if;
  if exists (
    select 1 from cleanup_817263_attempts a
    where not exists (select 1 from cleanup_817263_users u where u.id = a.user_id)
  ) then
    raise exception 'Cleanup stopped: an attempt belongs to a user outside the cohort.';
  end if;
  if (select count(*) from public.consent_events c join cleanup_817263_users u on u.id = c.user_id) <> 40 then
    raise exception 'Cleanup stopped: expected exactly 40 cohort consent events.';
  end if;
  if exists (select 1 from public.wallet_ledger w join cleanup_817263_users u on u.id = w.user_id)
     or exists (select 1 from public.payments p join cleanup_817263_users u on u.id = p.user_id)
     or exists (select 1 from public.passes x join cleanup_817263_users u on u.id = x.user_id)
     or exists (select 1 from public.coupon_redemptions c join cleanup_817263_users u on u.id = c.user_id)
     or exists (select 1 from public.referrals r join cleanup_817263_users u on u.id = r.referrer_id or u.id = r.referee_id)
     or exists (select 1 from public.level_progress l join cleanup_817263_users u on u.id = l.user_id)
     or exists (select 1 from public.wallet_ledger w join cleanup_817263_attempts a on a.id = w.attempt_id)
     or exists (select 1 from public.level_progress l join cleanup_817263_attempts a on a.id = l.source_attempt_id) then
    raise exception 'Cleanup stopped: unexpected protected dependent rows exist.';
  end if;
end $$;

delete from public.attempt_questions q
using cleanup_817263_attempts a
where q.attempt_id = a.id;

delete from public.consent_events c
using cleanup_817263_users u
where c.user_id = u.id;

delete from public.attempts_all a
using cleanup_817263_attempts t
where a.id = t.id;

delete from public.profiles p
using cleanup_817263_users u
where p.id = u.id;

commit;

-- After this transaction succeeds, delete the ten Auth users using:
-- node tests/k6/cleanup-users.mjs 817263
