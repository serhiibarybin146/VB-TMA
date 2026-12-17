create table public.bot_starts (
    telegram_id bigint primary key check (telegram_id > 0),
    username text,
    first_name text,
    source text not null,
    started_at timestamptz not null
);
alter table public.bot_starts enable row level security;
revoke all on public.bot_starts from public, anon, authenticated;
grant select, insert on public.bot_starts to service_role;

create view public.bot_funnel with (security_invoker = true) as
select b.telegram_id, b.username, b.first_name, b.source, b.started_at,
       u.created_at as first_app_open_at,
       case when u.id is null then 'bot_only'
            when u.created_at < b.started_at then 'existing_user'
            else 'opened_app' end as stage
from public.bot_starts b left join public.users u on u.id = b.telegram_id;
revoke all on public.bot_funnel from public, anon, authenticated;
grant select on public.bot_funnel to service_role;
