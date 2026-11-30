-- La encuesta de Pelipper: una pregunta a la vez (de `opens` a `closes`, días de España), un voto por código de
-- entrenador (se puede cambiar mientras está abierta). Los resultados solo se ven tras votar o cuando ya ha cerrado,
-- para no condicionar. Una encuesta nueva se crea insertando una fila en `polls` (opciones: [{"es": …, "en": …}]).
create table public.polls (
  id bigint generated always as identity primary key,
  question_es text not null,
  question_en text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  opens date not null,
  closes date not null,
  created_at timestamptz not null default now()
);
create table public.poll_votes (
  poll_id bigint not null references public.polls (id) on delete cascade,
  player uuid not null,
  option smallint not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, player)
);
alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
revoke all on public.polls, public.poll_votes from anon, authenticated;

-- La encuesta abierta (o la última, durante 7 días tras cerrar, para ver cómo quedó), con tu voto y, si ya votaste o
-- ha cerrado, el recuento por opción.
create function public.current_poll(p_player uuid)
returns table(id bigint, question_es text, question_en text, options jsonb, opens date, closes date, is_open boolean, my_vote smallint, counts int[], total int)
language sql stable security definer set search_path = '' as $$
  with t as (select (now() at time zone 'Europe/Madrid')::date as d),
  p as (select pl.* from public.polls pl, t where pl.opens <= t.d and pl.closes >= t.d - 7 order by pl.opens desc, pl.id desc limit 1),
  mine as (select v.option from public.poll_votes v, p where v.poll_id = p.id and v.player = p_player)
  select p.id, p.question_es, p.question_en, p.options, p.opens, p.closes, p.closes >= t.d, (select option from mine),
    case when p.closes < t.d or exists (select 1 from mine) then
      (select array_agg((select count(*) from public.poll_votes v where v.poll_id = p.id and v.option = i)::int order by i)
       from generate_series(0, jsonb_array_length(p.options) - 1) i) end,
    (select count(*)::int from public.poll_votes v where v.poll_id = p.id)
  from p, t
$$;

create function public.poll_vote(p_player uuid, p_poll bigint, p_option int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  select jsonb_array_length(options) into v_n from public.polls
  where id = p_poll and opens <= (now() at time zone 'Europe/Madrid')::date and closes >= (now() at time zone 'Europe/Madrid')::date;
  if v_n is null or p_option < 0 or p_option >= v_n then return false; end if;
  insert into public.poll_votes (poll_id, player, option) values (p_poll, p_player, p_option)
  on conflict (poll_id, player) do update set option = excluded.option, created_at = now();
  return true;
end $$;

revoke execute on function public.current_poll(uuid), public.poll_vote(uuid, bigint, int) from public;
grant execute on function public.current_poll(uuid), public.poll_vote(uuid, bigint, int) to anon, authenticated;

-- "Borrar mis datos" también borra tus votos.
create or replace function public.delete_my_data(p_player uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.results where player = p_player;
  delete from public.feedback where player = p_player;
  delete from public.saves where player = p_player;
  delete from public.nicknames where player = p_player;
  delete from public.push_subs where player = p_player;
  delete from public.poll_votes where player = p_player;
$$;

-- La primera: cómo se ve la dificultad del reto del día.
insert into public.polls (question_es, question_en, options, opens, closes) values (
  '¿Cómo ves la dificultad del reto del día?', 'How do you find the daily challenge difficulty?',
  '[{"es": "Demasiado fácil", "en": "Too easy"}, {"es": "Un poco fácil", "en": "A bit easy"}, {"es": "Justo bien", "en": "Just right"},
    {"es": "Un poco difícil", "en": "A bit hard"}, {"es": "Demasiado difícil", "en": "Too hard"}]',
  '2026-11-30', '2026-12-07');
