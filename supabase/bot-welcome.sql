alter table public.bot_starts add column welcome_claim uuid default gen_random_uuid();
grant update (welcome_claim) on public.bot_starts to service_role;
