-- =============================================================================
-- Scheduled maintenance inside Supabase (pg_cron) — works with ANY host
-- (Netlify, Vercel, a VPS). Run once in Supabase → SQL Editor. Re-running is safe:
-- cron.schedule() replaces a job with the same name.
-- Times are UTC: 21:05 UTC = 00:05 Asia/Baghdad.
-- On Vercel you may use vercel.json crons instead; do not run both (harmless, just double work).
-- =============================================================================
create extension if not exists pg_cron;

select cron.schedule('bahith-expire-subscriptions', '5 21 * * *', $$select public.expire_subscriptions()$$);
select cron.schedule('bahith-expire-quotations',   '10 21 * * *', $$select public.expire_quotations()$$);
select cron.schedule('bahith-purge-rate-limits',   '15 21 * * *', $$select public.purge_rate_limits()$$);

-- Check: select jobname, schedule, active from cron.job where jobname like 'bahith-%';
-- History: select jobid, status, start_time, return_message from cron.job_run_details order by start_time desc limit 20;
