-- Cover vote (Dec 12 2026). People pick cover a, b or c with their ready-to-print vote.
-- The leading cover is locked in when the 5th "yes" arrives. A tie goes to the earlier letter.
-- Safe to run more than once.
alter table public.book_votes add column if not exists cover text check (cover in ('a','b','c'));
alter table public.town_goals add column if not exists cover text check (cover in ('a','b','c'));

-- Counts only: no names or emails come out of this.
create or replace function public.book_cover_votes(p_town text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'a', count(*) filter (where cover = 'a'),
    'b', count(*) filter (where cover = 'b'),
    'c', count(*) filter (where cover = 'c'),
    'locked', (select cover from town_goals where town = p_town))
  from book_votes where town = p_town;
$$;

drop function if exists public.cast_book_vote(text,text,text,text);
create or replace function public.cast_book_vote(p_town text, p_name text, p_email text, p_choice text, p_cover text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(left(trim(coalesce(p_email,'')), 200)); v_name text := left(trim(coalesce(p_name,'')), 100); s jsonb; n int;
begin
  if v_name = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Please add your name and a real email.'); end if;
  if p_choice is null or p_choice not in ('yes','more') then return jsonb_build_object('ok', false, 'error', 'Please choose an answer.'); end if;
  if p_cover is not null and p_cover not in ('a','b','c') then return jsonb_build_object('ok', false, 'error', 'Please choose cover A, B or C.'); end if;
  s := book_progress(p_town);
  if s is null or not (s->>'votingOpen')::boolean then return jsonb_build_object('ok', false, 'error', 'Voting is not open for this town yet.'); end if;
  insert into book_votes(town, name, email, choice, cover) values (p_town, v_name, v_email, p_choice, p_cover)
    on conflict (town, email) do update set choice = excluded.choice, name = excluded.name, cover = coalesce(excluded.cover, book_votes.cover);
  select count(*) into n from book_votes where town = p_town and choice = 'yes';
  if n >= 5 then
    update town_goals set last_call_at = coalesce(last_call_at, now()), updated_at = now(),
      cover = coalesce(cover, (select v.cover from book_votes v where v.town = p_town and v.cover is not null group by v.cover order by count(*) desc, v.cover limit 1), 'a')
    where town = p_town;
  end if;
  return jsonb_build_object('ok', true, 'progress', book_progress(p_town));
end $$;

revoke all on function public.book_cover_votes(text), public.cast_book_vote(text,text,text,text,text) from public;
grant execute on function public.book_cover_votes(text), public.cast_book_vote(text,text,text,text,text) to anon, authenticated;
notify pgrst, 'reload schema';
