create table public.app_visits (
    user_id bigint not null references public.users(id) on delete cascade,
    session_key text not null,
    visited_at timestamptz not null default now(),
    origin text not null default 'telegram' check (origin in ('telegram','registration','log')),
    primary key (user_id, session_key)
);
create index app_visits_time_idx on public.app_visits (visited_at, user_id);
alter table public.app_visits enable row level security;
revoke all on public.app_visits from public, anon, authenticated;
grant select, insert on public.app_visits to service_role;

insert into public.app_visits(user_id, session_key, visited_at, origin)
select id, 'registration', created_at, 'registration' from public.users where created_at is not null;

create function public.record_app_visit(
    p_id bigint, p_username text, p_first_name text, p_last_name text,
    p_language_code text, p_session_key text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
    insert into public.users(id, username, first_name, last_name, language_code, created_at)
    values (p_id, p_username, p_first_name, p_last_name, p_language_code, now())
    on conflict (id) do update set
        username = excluded.username, first_name = excluded.first_name,
        last_name = excluded.last_name, language_code = excluded.language_code;

    insert into public.app_visits(user_id, session_key)
    values (p_id, p_session_key) on conflict do nothing;
end;
$$;
revoke all on function public.record_app_visit(bigint,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_app_visit(bigint,text,text,text,text,text) to service_role;

create view public.app_user_stats with (security_invoker = true) as
select u.id, u.username, u.first_name, u.created_at as first_open_at,
       max(v.visited_at) as last_open_at, count(v.user_id) as visit_count
from public.users u left join public.app_visits v on v.user_id=u.id
group by u.id;

create view public.app_daily_stats with (security_invoker = true) as
with per_user as (
    select (v.visited_at at time zone 'Europe/Oslo')::date as day, v.user_id,
           (u.created_at at time zone 'Europe/Oslo')::date as joined, count(*) as visits
    from public.app_visits v join public.users u on u.id=v.user_id
    group by 1,2,3
)
select day, count(*) as active_users, count(*) filter(where joined=day) as new_users,
       count(*) filter(where joined<day) as returning_users, sum(visits) as total_visits
from per_user group by day;
revoke all on public.app_user_stats, public.app_daily_stats from public, anon, authenticated;
grant select on public.app_user_stats, public.app_daily_stats to service_role;
