-- Reto del día en dos modos: Normal (tu equipo entrenado como en competitivo, modo 'normal') y Difícil (sin EVs, el de
-- siempre, modo 'reto'). Y los modos ya no van en una lista cerrada: Ghetsis (30-11) no estaba en ella y sus
-- resultados se rechazaban. Basta con que sea un identificador corto; la política de inserción sigue limitando el día.
alter table public.results drop constraint results_mode_check;
alter table public.results add constraint results_mode_check check (mode ~ '^[a-z]{2,16}$');

-- Avisos de Pelipper: no se le recuerda el reto a quien ya lo ha jugado hoy, en cualquiera de los dos modos.
create or replace function public.push_due(p_token text)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth, s.lang from public.push_subs s
  where private.push_ok(p_token)
    and extract(hour from now() at time zone s.tz) >= s.hour
    and (s.last_sent is null or s.last_sent < (date_trunc('day', now() at time zone s.tz) + make_interval(hours => s.hour)) at time zone s.tz)
    and not exists (select 1 from public.results r where r.player = s.player and r.mode in ('reto', 'normal')
                    and r.day = (now() at time zone 'Europe/Madrid')::date)
  limit 1000
$$;

-- Resumen de una semana del reto, ahora por modo (sin modo, el Difícil, como hasta ahora).
drop function public.weekly_reto(date, date);
create function public.weekly_reto(p_from date, p_to date, p_mode text default 'reto')
returns table(day date, players bigint, wins bigint, nickname text, nick_wins bigint)
language sql stable security definer set search_path = '' as $$
  select r.day, count(*), count(*) filter (where r.won), null::text, null::bigint
  from public.results r where r.mode = p_mode and r.day between p_from and p_to group by r.day
  union all
  select null::date, null::bigint, null::bigint, n.nickname, count(*)
  from public.results r join public.nicknames n on n.player = r.player
  where r.mode = p_mode and r.won and r.day between p_from and p_to
  group by n.nickname
$$;
revoke execute on function public.weekly_reto(date, date, text) from public;
grant execute on function public.weekly_reto(date, date, text) to anon, authenticated;
