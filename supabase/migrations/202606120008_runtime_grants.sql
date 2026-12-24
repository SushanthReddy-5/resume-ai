-- Apply only after 002, 003 and 005. Existing RLS policies remain in force.
begin;
do $$
begin
 if (select count(*) from pg_class where relnamespace='public'::regnamespace and relrowsecurity and relname in ('user_resumes','job_hunter_conversations','user_entitlements','job_hunter_subscriptions','purchases','razorpay_webhook_events')) <> 6
 or exists(select 1 from pg_policies where schemaname='public' and tablename in ('purchases','user_entitlements','job_hunter_subscriptions') and cmd <> 'SELECT')
 then raise exception 'Check RLS and apply payment policy remediation first'; end if;
end $$;
revoke insert,update,delete on public.user_entitlements,public.job_hunter_subscriptions,public.purchases from anon,authenticated;
grant select,insert,update on public.user_resumes,public.job_hunter_conversations to authenticated;
grant select,insert,update on public.user_entitlements,public.job_hunter_subscriptions to service_role;
grant select,insert on public.purchases,public.razorpay_webhook_events to service_role;
commit;
