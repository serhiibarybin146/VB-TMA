alter table public.bot_starts add column welcome_message_id bigint;
grant update (welcome_message_id) on public.bot_starts to service_role;
